<?php
if (!defined('ABSPATH')) { exit; }
final class AiRep24Woo_Metrics {
    const EVENTS = ['product_cards_shown','product_card_open','product_card_add_to_cart','product_card_add_to_cart_failed','product_card_wishlist'];
    public static function install() {
        global $wpdb; require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        dbDelta("CREATE TABLE {$wpdb->prefix}airep24_metrics (
            id varchar(36) NOT NULL,
            session_id varchar(80) NOT NULL,
            event_type varchar(64) NOT NULL,
            metric_value int NOT NULL DEFAULT 1,
            created_at datetime NOT NULL,
            PRIMARY KEY  (id),
            KEY session_time (session_id,created_at),
            KEY event_time (event_type,created_at)
        ) " . $wpdb->get_charset_collate() . ';');
    }
    public static function init() {
        add_action('airep24woo_metrics_cleanup', static function () { global $wpdb; $wpdb->query("DELETE FROM {$wpdb->prefix}airep24_metrics WHERE created_at < UTC_TIMESTAMP() - INTERVAL 365 DAY"); });
        if (!wp_next_scheduled('airep24woo_metrics_cleanup')) { wp_schedule_event(time() + DAY_IN_SECONDS, 'daily', 'airep24woo_metrics_cleanup'); }
    }
    public static function record($args, $identity) {
        $event = $args['eventType'] ?? ''; if (!in_array($event, self::EVENTS, true)) { return false; }
        global $wpdb; $table = $wpdb->prefix . 'airep24_metrics';
        $recent = (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM %i WHERE session_id = %s AND created_at >= UTC_TIMESTAMP() - INTERVAL 1 MINUTE", $table, $identity['sessionId']));
        if ($recent >= 120) { return false; }
        $meta = isset($args['meta']) && is_array($args['meta']) ? $args['meta'] : [];
        $value = $event === 'product_cards_shown' ? max(1, min(100, absint($meta['count'] ?? 1))) : 1;
        return (bool) $wpdb->insert($table, ['id' => wp_generate_uuid4(), 'session_id' => $identity['sessionId'], 'event_type' => $event, 'metric_value' => $value, 'created_at' => gmdate('Y-m-d H:i:s')]);
    }
    public static function summary($days = 30) {
        global $wpdb; $days = max(1, min(365, absint($days))); $table = $wpdb->prefix . 'airep24_metrics';
        $rows = $wpdb->get_results($wpdb->prepare("SELECT event_type, SUM(metric_value) AS value FROM %i WHERE created_at >= UTC_TIMESTAMP() - INTERVAL %d DAY GROUP BY event_type", $table, $days), ARRAY_A);
        $totals = array_fill_keys(self::EVENTS, 0); foreach ($rows as $row) { $totals[$row['event_type']] = (int) $row['value']; }
        $series = $wpdb->get_results($wpdb->prepare("SELECT DATE(created_at) AS day, event_type, SUM(metric_value) AS value FROM %i WHERE created_at >= UTC_TIMESTAMP() - INTERVAL %d DAY GROUP BY DATE(created_at),event_type ORDER BY day", $table, $days), ARRAY_A);
        return ['success' => true, 'days' => $days, 'totals' => $totals, 'series' => $series];
    }
}
