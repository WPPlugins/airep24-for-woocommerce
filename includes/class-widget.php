<?php
if (!defined('ABSPATH')) { exit; }
final class AiRep24Woo_Widget {
    public static function init() { add_action('wp_enqueue_scripts', [__CLASS__, 'enqueue']); }
    public static function enqueue() {
        $s = AiRep24Woo_Settings::get();
        if (is_admin() || !AiRep24Woo_Settings::is_connected() || empty($s['widget_enabled'])) { return; }
        wp_enqueue_style('airep24woo-widget', AIREP24WOO_URL . 'assets/airep24-widget.css', [], AIREP24WOO_VERSION);
        $deps = [];
        foreach (['i18n','product-options','cart-recommendations'] as $module) {
            $handle = 'airep24woo-' . $module; wp_enqueue_script($handle, AIREP24WOO_URL . 'assets/airep24-' . ($module === 'i18n' ? 'widget-i18n' : $module) . '.js', [], AIREP24WOO_VERSION, true); $deps[] = $handle;
        }
        wp_enqueue_script('airep24woo-widget', AIREP24WOO_URL . 'assets/airep24-widget.js', $deps, AIREP24WOO_VERSION, true);
        $endpoints = [];
        foreach (['config','chat','status','history','memory','forget','analytics','voice','cart','add','options','orders','alerts'] as $op) { $endpoints[$op] = rest_url('airep24/v1/storefront/' . $op); }
        $product = is_product() ? wc_get_product(get_queried_object_id()) : false;
        wp_add_inline_script('airep24woo-widget', 'window.AiRep24StorefrontContext=' . wp_json_encode([
            'SHOP_DOMAIN' => wp_parse_url(home_url(), PHP_URL_HOST), 'SHOP_CURRENCY' => get_woocommerce_currency(), 'SHOPIFY_CUSTOMER_ID' => is_user_logged_in() ? 'authenticated' : '',
            'SHOPIFY_COLLECTIONS_URL' => wc_get_page_permalink('shop'), 'SHOPIFY_PAGE_CONTEXT' => ['type' => $product ? 'product' : (is_cart() ? 'cart' : 'page'), 'title' => wp_get_document_title(), 'url' => home_url(add_query_arg([])), 'product' => $product ? ['id' => (string) $product->get_id(), 'title' => $product->get_name(), 'url' => get_permalink($product->get_id())] : null],
            'endpoints' => $endpoints, 'restNonce' => is_user_logged_in() ? wp_create_nonce('wp_rest') : '',
        ]) . ';', 'before');
    }
}
