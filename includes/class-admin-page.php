<?php
if (!defined('ABSPATH')) { exit; }
final class AiRep24Woo_Admin_Page {
    public static function init() {
        add_action('admin_menu', [__CLASS__, 'menu']);
        add_action('admin_enqueue_scripts', [__CLASS__, 'assets']);
    }
    public static function menu() { add_submenu_page('woocommerce', 'AiRep24', 'AiRep24', 'manage_woocommerce', 'airep24woo', [__CLASS__, 'render']); }
    public static function assets($hook) {
        if ($hook !== 'woocommerce_page_airep24woo') { return; }
        wp_enqueue_style('airep24woo-admin', AIREP24WOO_URL . 'assets/admin.css', [], AIREP24WOO_VERSION);
        wp_enqueue_script('airep24woo-admin', AIREP24WOO_URL . 'assets/admin.js', [], AIREP24WOO_VERSION, true);
        wp_add_inline_script('airep24woo-admin', 'window.AiRep24Admin=' . wp_json_encode(['url' => rest_url('airep24/v1/admin'), 'nonce' => wp_create_nonce('wp_rest'), 'connected' => AiRep24Woo_Settings::is_connected(), 'store' => get_bloginfo('name'), 'shopUrl' => home_url('/'), 'locale' => determine_locale()]) . ';', 'before');
    }
    public static function render() {
        if (!current_user_can('manage_woocommerce')) { return; }
        echo '<div id="airep24-admin" class="ar-workspace"><header class="ar-header"><a class="ar-brand" href="#overview">AiRep24</a><span>' . esc_html__('Store assistant', 'airep24-for-woocommerce') . '</span></header><nav aria-label="' . esc_attr__('AiRep24 navigation', 'airep24-for-woocommerce') . '"></nav><div class="ar-notice" role="status" aria-live="polite" hidden></div><main aria-busy="true"><p>' . esc_html__('Loading your assistant…', 'airep24-for-woocommerce') . '</p></main></div>';
    }
}
