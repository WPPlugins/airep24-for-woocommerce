<?php
if (!defined('ABSPATH')) { exit; }
/** Bounded, retryable product and order-method updates between full snapshots. */
final class AiRep24Woo_Delta_Sync {
    const HOOK = 'airep24woo_delta_step';
    public static function install() {
        global $wpdb; require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        dbDelta("CREATE TABLE {$wpdb->prefix}airep24_delta_queue (
            entry_key varchar(80) NOT NULL,
            kind varchar(16) NOT NULL,
            object_id bigint unsigned NOT NULL,
            requested_at decimal(20,6) NOT NULL,
            attempts int NOT NULL DEFAULT 0,
            next_attempt_at datetime NULL,
            error text NULL,
            PRIMARY KEY  (entry_key),
            KEY pending (attempts,next_attempt_at)
        ) " . $wpdb->get_charset_collate() . ';');
    }
    public static function init() {
        add_action(self::HOOK, [__CLASS__, 'step']);
        foreach (['woocommerce_update_product','woocommerce_new_product','woocommerce_update_product_variation','woocommerce_new_product_variation'] as $hook) { add_action($hook, [__CLASS__, 'product_changed']); }
        add_action('save_post_product', [__CLASS__, 'product_changed']);
        add_action('save_post_product_variation', [__CLASS__, 'product_changed']);
        add_action('woocommerce_product_set_stock', [__CLASS__, 'stock_changed']);
        add_action('woocommerce_variation_set_stock', [__CLASS__, 'stock_changed']);
        foreach (['before_delete_post','wp_trash_post','untrashed_post'] as $hook) { add_action($hook, [__CLASS__, 'product_deleted']); }
        foreach (['woocommerce_new_order','woocommerce_update_order','woocommerce_order_status_changed','woocommerce_order_refunded'] as $hook) { add_action($hook, [__CLASS__, 'order_changed']); }
        if (AiRep24Woo_Settings::is_connected() && AiRep24Woo_Settings::get()['auto_sync'] && self::status()['pendingUpdates'] > 0 && (!function_exists('as_has_scheduled_action') || !as_has_scheduled_action(self::HOOK, [], 'airep24woo'))) { self::schedule(); }
    }
    private static function schedule($delay = 2) {
        if (function_exists('as_schedule_single_action')) { as_schedule_single_action(time() + $delay, self::HOOK, [], 'airep24woo', false); }
        elseif (!wp_next_scheduled(self::HOOK)) { wp_schedule_single_event(time() + $delay, self::HOOK); }
    }
    private static function enqueue($kind, $id) {
        if (!AiRep24Woo_Settings::is_connected() || !$id) { return; }
        $s = AiRep24Woo_Settings::get();
        if ($kind === 'product' && empty($s['data_sources']['products'])) { return; }
        if ($kind === 'order' && empty($s['data_sources']['payments']) && empty($s['data_sources']['shipping'])) { return; }
        global $wpdb;
        $wpdb->replace($wpdb->prefix . 'airep24_delta_queue', ['entry_key' => $kind . ':' . $id, 'kind' => $kind, 'object_id' => $id, 'requested_at' => sprintf('%.6f', microtime(true)), 'attempts' => 0, 'next_attempt_at' => null, 'error' => null]);
        if ($s['auto_sync']) { self::schedule(); }
    }
    public static function product_changed($id) {
        $id = absint($id); if (wp_is_post_revision($id)) { return; }
        $p = wc_get_product($id); if ($p && $p->is_type('variation')) { $id = $p->get_parent_id(); }
        self::enqueue('product', $id);
    }
    public static function stock_changed($product) { if ($product instanceof WC_Product) { self::product_changed($product->get_id()); } }
    public static function product_deleted($id) {
        $type = get_post_type($id); if (!in_array($type, ['product','product_variation'], true)) { return; }
        self::enqueue('product', $type === 'product_variation' ? wp_get_post_parent_id($id) : absint($id));
    }
    public static function order_changed($id) { self::enqueue('order', absint($id)); }
    public static function status() {
        global $wpdb; $table = $wpdb->prefix . 'airep24_delta_queue';
        return ['pendingUpdates' => (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM %i WHERE attempts < 5", $table)), 'failedUpdates' => (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM %i WHERE attempts >= 5", $table))];
    }
    public static function discard_before($time) {
        global $wpdb; $wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->prefix}airep24_delta_queue WHERE requested_at <= %s", sprintf('%.6f', $time)));
    }
    public static function step() {
        if (!AiRep24Woo_Settings::is_connected()) { return; }
        if (!AiRep24Woo_Settings::get()['auto_sync']) { return; }
        $now = time(); if (!add_option('airep24woo_delta_lock', $now, '', false)) { if ((int) get_option('airep24woo_delta_lock') < $now - 300) { delete_option('airep24woo_delta_lock'); self::schedule(); } return; }
        global $wpdb; $table = $wpdb->prefix . 'airep24_delta_queue'; $row = null;
        try {
            $row = $wpdb->get_row($wpdb->prepare("SELECT * FROM %i WHERE attempts < 5 AND (next_attempt_at IS NULL OR next_attempt_at <= UTC_TIMESTAMP()) ORDER BY requested_at,entry_key LIMIT 1", $table), ARRAY_A);
            if (!$row) { return; }
            $client = new AiRep24Woo_API_Client(); $s = AiRep24Woo_Settings::get();
            if ($row['kind'] === 'product') {
                $p = wc_get_product($row['object_id']); $post = get_post($row['object_id']);
                $deleted = !$p || !$post || $post->post_status !== 'publish' || $post->post_password || !$p->is_visible() || empty($s['data_sources']['products']);
                $items = $deleted ? [] : AiRep24Woo_Sync::product_family($p);
                $payload = ['productId' => 'woo:product:' . $row['object_id'], 'eventAt' => (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d\TH:i:s.v\Z'), 'deleted' => (bool) $deleted, 'items' => $items];
                if (strlen(wp_json_encode($payload)) > 6 * 1024 * 1024) { AiRep24Woo_Sync::request_start(); throw new RuntimeException('Large product update is queued for a complete snapshot.'); }
                $result = $client->request('POST', '/product-family', $payload, 65);
            } else {
                $order = wc_get_order($row['object_id']); $payments = []; $shipping = [];
                if ($order) {
                    if (!empty($s['data_sources']['payments']) && $order->get_payment_method_title()) { $payments[] = $order->get_payment_method_title(); }
                    if (!empty($s['data_sources']['shipping'])) { foreach ($order->get_shipping_methods() as $line) { if ($line->get_name()) { $shipping[] = $line->get_name(); } } }
                }
                $result = $client->request('POST', '/order-methods', ['paymentNames' => $payments, 'shippingNames' => $shipping]);
            }
            if (is_wp_error($result)) { throw new RuntimeException($result->get_error_message()); }
            // An event arriving during the request keeps its newer queue row.
            $wpdb->delete($table, ['entry_key' => $row['entry_key'], 'requested_at' => $row['requested_at']], ['%s','%s']);
        } catch (Throwable $e) {
            if ($row) { $wpdb->query($wpdb->prepare("UPDATE %i SET attempts = attempts + 1, next_attempt_at = %s, error = %s WHERE entry_key = %s AND requested_at = %s", $table, gmdate('Y-m-d H:i:s', time() + min(300, 10 * (2 ** (int) $row['attempts']))), sanitize_text_field($e->getMessage()), $row['entry_key'], $row['requested_at'])); }
        } finally {
            delete_option('airep24woo_delta_lock');
            if ((int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM %i WHERE attempts < 5", $table)) > 0) { self::schedule(10); }
        }
    }
}
