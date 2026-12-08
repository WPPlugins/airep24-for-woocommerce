<?php

if (!defined('ABSPATH')) {
    exit;
}

final class AiRep24Woo_Plugin
{
    private static $instance = null;

    public static function instance()
    {
        if (self::$instance === null) {
            self::$instance = new self();
        }
        return self::$instance;
    }

    public static function activate()
    {
        $settings = AiRep24Woo_Settings::get();
        if (empty($settings['installation_id'])) { $settings['installation_id'] = wp_generate_uuid4(); }
        AiRep24Woo_Settings::update($settings);
        AiRep24Woo_Sync::install();
        AiRep24Woo_Delta_Sync::install();
        AiRep24Woo_Alerts::install();
        AiRep24Woo_Metrics::install();
        AiRep24Woo_Mobile::install();
        update_option('airep24woo_schema_version', AIREP24WOO_VERSION, false);
        if (AiRep24Woo_Settings::is_connected()) { AiRep24Woo_Sync::changed(); }
    }

    public function init()
    {
        if (!class_exists('WooCommerce')) { return; }
        if (get_option('airep24woo_schema_version') !== AIREP24WOO_VERSION) { self::activate(); }
        AiRep24Woo_REST::init();
        AiRep24Woo_Mobile::init();
        AiRep24Woo_Alerts::init();
        AiRep24Woo_Metrics::init();
        AiRep24Woo_Admin_Page::init();
        AiRep24Woo_Widget::init();
        AiRep24Woo_Sync::init();
        AiRep24Woo_Delta_Sync::init();
    }
}

add_action('before_woocommerce_init', static function () {
    if (class_exists('Automattic\\WooCommerce\\Utilities\\FeaturesUtil')) {
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility('custom_order_tables', AIREP24WOO_FILE, true);
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility('cart_checkout_blocks', AIREP24WOO_FILE, true);
    }
});

register_deactivation_hook(AIREP24WOO_FILE, static function () {
    foreach (['airep24woo_sync_daily','airep24woo_sync_start','airep24woo_sync_step','airep24woo_delta_step','airep24woo_check_alerts','airep24woo_metrics_cleanup'] as $hook) {
        wp_clear_scheduled_hook($hook);
        if (function_exists('as_unschedule_all_actions')) { as_unschedule_all_actions($hook, [], 'airep24woo'); }
    }
});
