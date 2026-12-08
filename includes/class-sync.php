<?php
if (!defined('ABSPATH')) { exit; }

final class AiRep24Woo_Sync {
    const JOB = 'airep24woo_sync_job';
    const HOOK = 'airep24woo_sync_step';
    public static function install() {
        global $wpdb;
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        dbDelta("CREATE TABLE {$wpdb->prefix}airep24_sync_items (
            run_id varchar(36) NOT NULL,
            ordinal bigint unsigned NOT NULL,
            payload longtext NOT NULL,
            PRIMARY KEY  (run_id,ordinal)
        ) " . $wpdb->get_charset_collate() . ';');
    }
    public static function init() {
        add_action(self::HOOK, [__CLASS__, 'step']);
        add_action('save_post_page', [__CLASS__, 'changed']);
        add_action('save_post_post', [__CLASS__, 'changed']);
        add_action('save_post_shop_coupon', [__CLASS__, 'changed']);
        add_action('save_post_wp_navigation', [__CLASS__, 'changed']);
        add_action('wp_update_nav_menu', [__CLASS__, 'changed']);
        add_action('switch_theme', [__CLASS__, 'changed']);
        add_action('deleted_post', [__CLASS__, 'deleted_content'], 10, 2);
        foreach (['created_product_cat','edited_product_cat','delete_product_cat','created_product_tag','edited_product_tag','delete_product_tag','created_product_brand','edited_product_brand','delete_product_brand','woocommerce_shipping_zone_method_added','woocommerce_shipping_zone_method_status_toggled','woocommerce_shipping_zone_method_deleted','woocommerce_shipping_zone_updated','woocommerce_tax_rate_added','woocommerce_tax_rate_updated','woocommerce_tax_rate_deleted'] as $hook) { add_action($hook, [__CLASS__, 'changed']); }
        add_action('updated_option', static function ($option) { if (strpos($option, 'woocommerce_') === 0 || in_array($option, ['blogname','blogdescription','wp_page_for_privacy_policy'], true)) { self::changed(); } });
        add_action('woocommerce_delete_order', [__CLASS__, 'changed']);
        add_action('airep24woo_sync_daily', [__CLASS__, 'periodic']);
        add_action('airep24woo_sync_start', [__CLASS__, 'automatic_start']);
        $periodic = wp_get_scheduled_event('airep24woo_sync_daily');
        if ($periodic && $periodic->schedule !== 'hourly') { wp_clear_scheduled_hook('airep24woo_sync_daily'); }
        if (!wp_next_scheduled('airep24woo_sync_daily')) { wp_schedule_event(time() + HOUR_IN_SECONDS, 'hourly', 'airep24woo_sync_daily'); }
        $job = get_option(self::JOB, []);
        if (AiRep24Woo_Settings::is_connected() && in_array($job['status'] ?? '', ['collecting','uploading'], true) && (!function_exists('as_has_scheduled_action') || !as_has_scheduled_action(self::HOOK, [], 'airep24woo'))) { self::schedule(); }
    }
    private static function schedule($delay = 2) {
        if (function_exists('as_schedule_single_action')) { as_schedule_single_action(time() + $delay, self::HOOK, [], 'airep24woo', false); }
        elseif (!wp_next_scheduled(self::HOOK)) { wp_schedule_single_event(time() + $delay, self::HOOK); }
    }
    public static function deleted_content($id, $post) { if ($post && in_array($post->post_type, ['page','post','shop_coupon'], true)) { self::changed(); } }
    public static function changed() {
        if (!AiRep24Woo_Settings::is_connected()) { return; }
        if (!AiRep24Woo_Settings::get()['auto_sync']) { update_option('airep24woo_sync_dirty', true, false); return; }
        $job = get_option(self::JOB, []);
        if (in_array($job['status'] ?? '', ['collecting','uploading'], true)) { update_option('airep24woo_sync_dirty', true, false); return; }
        self::request_start();
    }
    public static function request_start() {
        if (!AiRep24Woo_Settings::get()['auto_sync']) { return; }
        if (function_exists('as_schedule_single_action')) { as_schedule_single_action(time() + 2, 'airep24woo_sync_start', [], 'airep24woo', true); }
        elseif (!wp_next_scheduled('airep24woo_sync_start')) { wp_schedule_single_event(time() + 2, 'airep24woo_sync_start'); }
    }
    public static function periodic() {
        if (!AiRep24Woo_Settings::is_connected() || !AiRep24Woo_Settings::get()['auto_sync']) { return; }
        $remote = (new AiRep24Woo_API_Client())->console('bootstrap'); if (is_wp_error($remote)) { return; }
        $last = strtotime($remote['lastSync']['finishedAt'] ?? '') ?: 0;
        if ($last + DAY_IN_SECONDS <= time()) { self::request_start(); }
    }
    public static function status() {
        $job = get_option(self::JOB, []);
        return array_merge(AiRep24Woo_Delta_Sync::status(), array_intersect_key($job, array_flip(['id','status','stage','count','uploaded','startedAt','finishedAt','error','attempts','ordersScanned','counts'])));
    }
    public static function automatic_start() {
        if (AiRep24Woo_Settings::get()['auto_sync']) { return self::start(); }
    }
    public static function start() {
        if (!AiRep24Woo_Settings::is_connected()) { return new WP_Error('not_connected', 'Connect first.'); }
        $current = get_option(self::JOB, []);
        if (in_array($current['status'] ?? '', ['collecting','uploading'], true)) { self::schedule(); return self::status(); }
        if (($current['status'] ?? '') === 'failed') { self::cancel(); }
        self::install();
        $run_id = wp_generate_uuid4();
        $lease = (new AiRep24Woo_API_Client())->request('POST', '/snapshots', ['id' => $run_id]);
        if (is_wp_error($lease)) { return $lease; }
        $s = AiRep24Woo_Settings::get(); $sources = $s['data_sources'];
        $types = []; if (!empty($sources['products'])) { $types[] = 'product'; }
        if (!empty($sources['pages']) || !empty($sources['policies'])) { $types[] = 'page'; $types[] = 'post'; }
        if (!empty($sources['discounts'])) { $types[] = 'shop_coupon'; }
        $ids = $types ? get_posts(['post_type' => $types, 'post_status' => 'publish', 'numberposts' => -1, 'fields' => 'ids', 'orderby' => 'ID', 'order' => 'ASC', 'suppress_filters' => false]) : [];
        $job = ['id' => $run_id, 'status' => 'collecting', 'stage' => 'posts', 'ids' => $ids, 'cursor' => 0, 'count' => 0, 'uploaded' => 0, 'chunk' => 0, 'sources' => $sources, 'attempts' => 0, 'ordersScanned' => 0, 'paymentNames' => [], 'shippingNames' => [], 'counts' => [], 'startedAt' => $lease['startedAt'], 'localStartedAt' => microtime(true)];
        update_option(self::JOB, $job, false); delete_option('airep24woo_sync_dirty'); self::schedule(); return self::status();
    }
    public static function cancel() {
        $job = get_option(self::JOB, []);
        if (!empty($job['remote_started'])) { (new AiRep24Woo_API_Client())->request('DELETE', '/imports/' . rawurlencode($job['id'])); }
        global $wpdb; if (!empty($job['id'])) { $wpdb->delete($wpdb->prefix . 'airep24_sync_items', ['run_id' => $job['id']]); }
        delete_option(self::JOB); wp_clear_scheduled_hook(self::HOOK);
        if (function_exists('as_unschedule_all_actions')) { as_unschedule_all_actions(self::HOOK, [], 'airep24woo'); }
    }
    public static function knowledge_items($type, $id, $title, $content, $attrs = []) {
        $content = trim($content); if ($content === '') { return []; }
        $parts = preg_split('/(.{1,12000})/us', $content, -1, PREG_SPLIT_NO_EMPTY | PREG_SPLIT_DELIM_CAPTURE);
        $items = []; $total = count($parts);
        foreach ($parts as $index => $part) {
            $payload = ['sourceType' => $type, 'externalId' => 'woo:' . $type . ':' . $id . ($index ? ':part:' . $index : ''), 'title' => mb_substr($title, 0, 2000), 'content' => $part, 'attributes' => array_merge(['platform' => 'woocommerce'], $attrs)];
            if ($type === 'product' && !$index) { $payload['attributes']['rawChunkCount'] = $total - 1; $payload['attributes']['rawContentHash'] = hash('sha256', $content); }
            if ($index && in_array($type, ['product','policy','page','article','collection'], true)) {
                $payload['sourceType'] = $type . '_detail';
                $payload['attributes'] = ['platform' => 'woocommerce', 'productId' => (string) $id, 'parentExternalId' => 'woo:' . $type . ':' . $id, 'url' => $attrs['url'] ?? '', 'chunkIndex' => $index, 'chunkCount' => $total];
            }
            $items[] = $payload;
        }
        return $items;
    }
    private static function stage(&$job, $payload) {
        global $wpdb;
        if (!$wpdb->replace($wpdb->prefix . 'airep24_sync_items', ['run_id' => $job['id'], 'ordinal' => $job['count'], 'payload' => wp_json_encode($payload)], ['%s','%d','%s'])) { throw new RuntimeException('Could not stage store data.'); }
        $job['count']++; $job['counts'][$payload['sourceType']] = ($job['counts'][$payload['sourceType']] ?? 0) + 1;
    }
    private static function item(&$job, $type, $id, $title, $content, $attrs = []) {
        foreach (self::knowledge_items($type, $id, $title, $content, $attrs) as $payload) { self::stage($job, $payload); }
    }
    public static function product_family($product) {
        $p = self::product_payload($product); $p['title'] = $p['name']; $p['currency'] = get_woocommerce_currency(); $p['available'] = $product->is_in_stock(); $p['availableForSale'] = $product->is_purchasable() && $product->is_in_stock(); $p['requiresStorefrontVariantSelection'] = $product->is_type('variable') && count($product->get_children()) > 1;
        $p['variantCount'] = count($p['variantData']);
        $p['productSpecs'] = array_values(array_map(static function ($attribute) { return $attribute['name'] . ': ' . implode(', ', $attribute['values']); }, array_filter($p['attributes'], static function ($attribute) { return $attribute['visible'] && !empty($attribute['values']); })));
        if ($p['weight'] !== '') { $p['productSpecs'][] = 'Weight: ' . $p['weight'] . ' ' . get_option('woocommerce_weight_unit'); }
        foreach ($p['dimensions'] as $key => $value) { if ($value !== '') { $p['productSpecs'][] = ucfirst($key) . ': ' . $value . ' ' . get_option('woocommerce_dimension_unit'); } }
        $p['price'] = (string) wc_get_price_to_display($product);
        foreach ($p['variantData'] as &$variant) {
            $v = wc_get_product($variant['id']); $variant['title'] = $v ? wc_get_formatted_variation($v, true, false, false) : '';
            $variant['availableForSale'] = $v && $v->is_in_stock() && $v->is_purchasable(); $variant['available'] = (bool) $variant['availableForSale'];
            $variant['inventoryQuantity'] = $v && $v->managing_stock() ? (int) $v->get_stock_quantity() : null;
            $variant['selectedOptions'] = array_map(static function ($key, $value) { return ['name' => wc_attribute_label($key), 'value' => $value]; }, array_keys($variant['attributes']), array_values($variant['attributes']));
            $variant['price'] = $v ? (string) wc_get_price_to_display($v) : '';
        } unset($variant);
        if ($p['variantData']) { $prices = array_values(array_filter(array_column($p['variantData'], 'price'), 'is_numeric')); if ($prices) { $p['priceMin'] = min(array_map('floatval', $prices)); $p['priceMax'] = max(array_map('floatval', $prices)); } }
        $content = $p['name'] . "\n" . $p['description'] . "\n" . $p['shortDescription'] . "\n" . wp_json_encode($p);
        $attrs = $p; unset($attrs['description'], $attrs['shortDescription'], $attrs['publicMetafields']);
        return self::knowledge_items('product', $product->get_id(), $p['name'], $content, $attrs);
    }
    public static function step() {
        $now = time();
        if (!add_option('airep24woo_sync_lock', $now, '', false)) {
            if ((int) get_option('airep24woo_sync_lock') < $now - 300) { delete_option('airep24woo_sync_lock'); self::schedule(); }
            return;
        }
        $job = get_option(self::JOB, []);
        $checkpoint = $job;
        try {
            if (!AiRep24Woo_Settings::is_connected() || !in_array($job['status'] ?? '', ['collecting','uploading'], true)) { return; }
            $client = new AiRep24Woo_API_Client();
            if ($job['stage'] === 'posts') {
                // Keep catalog throughput while bounding serial public-page reads per worker step.
                $batch = []; $pages = 0;
                foreach (array_slice($job['ids'], $job['cursor'], 25) as $candidate_id) {
                    $candidate = get_post($candidate_id);
                    if ($candidate && in_array($candidate->post_type, ['page','post'], true) && ++$pages > 5) { break; }
                    $batch[] = $candidate_id;
                }
                foreach ($batch as $id) {
                    $post = get_post($id); if (!$post || $post->post_status !== 'publish' || $post->post_password) { continue; }
                    if ($post->post_type === 'product') {
                        $product = wc_get_product($id); if (!$product || !$product->is_visible()) { continue; }
                        foreach (self::product_family($product) as $payload) { self::stage($job, $payload); }
                    } elseif ($post->post_type === 'shop_coupon') {
                        // Coupons are opt-in. Never expose private/individual email restrictions as knowledge.
                        $c = new WC_Coupon($id); if (($c->get_usage_limit() && $c->get_usage_count() >= $c->get_usage_limit()) || $c->get_email_restrictions() || ($c->get_date_expires() && $c->get_date_expires()->getTimestamp() < time())) { continue; }
                        $data = ['code' => $c->get_code(), 'amount' => $c->get_amount(), 'type' => $c->get_discount_type(), 'minimumAmount' => $c->get_minimum_amount(), 'maximumAmount' => $c->get_maximum_amount(), 'freeShipping' => $c->get_free_shipping(), 'individualUse' => $c->get_individual_use(), 'productIds' => $c->get_product_ids(), 'excludedProductIds' => $c->get_excluded_product_ids(), 'categoryIds' => $c->get_product_categories(), 'excludedCategoryIds' => $c->get_excluded_product_categories(), 'excludeSaleItems' => $c->get_exclude_sale_items(), 'expiresAt' => $c->get_date_expires() ? $c->get_date_expires()->date('c') : null, 'usageLimit' => $c->get_usage_limit(), 'usageCount' => $c->get_usage_count(), 'description' => wp_strip_all_tags($c->get_description())];
                        self::item($job, 'discount', $id, $c->get_code(), wp_json_encode($data), $data);
                    } else {
                        if ($post->post_password) { continue; }
                        $policy_ids = array_filter([get_option('wp_page_for_privacy_policy'), get_option('woocommerce_terms_page_id'), get_option('woocommerce_refund_returns_page_id')]);
                        $policy = in_array($id, array_map('intval', $policy_ids), true);
                        if ($policy ? empty($job['sources']['policies']) : empty($job['sources']['pages'])) { continue; }
                        $attrs = ['url' => get_permalink($id)];
                        if ($policy) { $attrs['policyType'] = (int) get_option('wp_page_for_privacy_policy') === $id ? 'privacy' : ((int) get_option('woocommerce_terms_page_id') === $id ? 'terms' : 'refund'); }
                        self::item($job, $policy ? 'policy' : 'page', $id, get_the_title($post), get_the_title($post) . "\nURL: " . get_permalink($id) . "\n" . AiRep24Woo_Site_Context::page_text($post->post_content), $attrs);
                        if (!empty($job['sources']['pages'])) {
                            $public = AiRep24Woo_Site_Context::page_html($post);
                            foreach (AiRep24Woo_Site_Context::actions($public['html'], get_permalink($id)) as $action) { $action['attributes']['collectionMode'] = $public['mode']; self::stage($job, $action); }
                        }
                    }
                }
                $job['cursor'] += count($batch);
                if ($job['cursor'] >= count($job['ids'])) { unset($job['ids']); $job['stage'] = 'categories'; $job['cursor'] = 0; }
            } elseif ($job['stage'] === 'categories') {
                $terms = !empty($job['sources']['products']) ? get_terms(['taxonomy' => 'product_cat', 'hide_empty' => false, 'number' => 100, 'offset' => $job['cursor'], 'orderby' => 'term_id', 'order' => 'ASC']) : [];
                if (is_wp_error($terms)) { throw new RuntimeException($terms->get_error_message()); }
                foreach ($terms as $term) { $url = get_term_link($term); if (is_wp_error($url)) { throw new RuntimeException($url->get_error_message()); } self::item($job, 'collection', $term->term_id, $term->name, $term->name . "\n" . wp_strip_all_tags($term->description) . "\nURL: " . $url, ['id' => (string) $term->term_id, 'url' => $url]); }
                $job['cursor'] += count($terms); if (count($terms) < 100) { $job['stage'] = 'order_history'; $job['orderPage'] = 1; }
            } elseif ($job['stage'] === 'order_history') {
                if (!empty($job['sources']['payments']) || !empty($job['sources']['shipping'])) {
                    // Same contract as Shopify's full order sweep: inspect every
                    // order for observed gateway/shipping names. No individual
                    // order, address, customer email or payment data is indexed.
                    $page = wc_get_orders(['limit' => 50, 'page' => $job['orderPage'], 'paginate' => true, 'return' => 'ids', 'orderby' => 'id', 'order' => 'ASC', 'status' => array_keys(wc_get_order_statuses())]);
                    if (!is_object($page) || !isset($page->orders, $page->max_num_pages)) { throw new RuntimeException('Order history pagination is incomplete.'); }
                    foreach ($page->orders as $id) {
                        $order = wc_get_order($id); if (!$order) { throw new RuntimeException('An order changed during sync. Retry the complete snapshot.'); }
                        $job['ordersScanned']++;
                        if (!empty($job['sources']['payments']) && $order->get_payment_method_title()) { $job['paymentNames'][$order->get_payment_method_title()] = true; }
                        if (!empty($job['sources']['shipping'])) { foreach ($order->get_shipping_methods() as $line) { if ($line->get_name()) { $job['shippingNames'][$line->get_name()] = true; } } }
                    }
                    $job['orderPage']++;
                    if ($job['orderPage'] > $page->max_num_pages) { $job['stage'] = 'settings'; }
                } else { $job['stage'] = 'settings'; }
            } elseif ($job['stage'] === 'settings') {
                if (!empty($job['sources']['pages'])) { foreach (AiRep24Woo_Site_Context::menu_actions() as $action) { self::stage($job, $action); } }
                self::item($job, 'shop_metadata', 'store', get_bloginfo('name'), wp_json_encode(['name' => get_bloginfo('name'), 'url' => home_url('/'), 'language' => get_locale(), 'currency' => get_woocommerce_currency(), 'timezone' => wp_timezone_string()]));
                self::item($job, 'shop_preferences', 'preferences', 'Online store preferences', wp_json_encode(['description' => get_bloginfo('description'), 'locale' => get_locale(), 'currency' => get_woocommerce_currency(), 'currencyPosition' => get_option('woocommerce_currency_pos'), 'priceDecimals' => wc_get_price_decimals(), 'weightUnit' => get_option('woocommerce_weight_unit'), 'dimensionUnit' => get_option('woocommerce_dimension_unit'), 'sellingCountries' => array_keys(WC()->countries->get_allowed_countries()), 'checkoutUrl' => wc_get_checkout_url(), 'cartUrl' => wc_get_cart_url(), 'catalogUrl' => wc_get_page_permalink('shop')]));
                if (!empty($job['sources']['shipping'])) { foreach (self::shipping_payload() as $zone) { self::item($job, 'shipping_zone', $zone['id'], $zone['name'], wp_json_encode($zone), $zone); } }
                if (!empty($job['sources']['payments'])) { self::item($job, 'payment_settings', 'payments', 'Payment methods', wp_json_encode(self::payment_payload())); self::item($job, 'tax_settings', 'taxes', 'Tax display', wp_json_encode(self::tax_payload())); }
                if (!empty($job['sources']['payments'])) { self::item($job, 'payment_method_history', 'history', 'Payment methods observed in order history', 'Historical methods, not a guarantee of current availability: ' . wp_json_encode(array_keys($job['paymentNames'])), ['version' => 1, 'names' => array_keys($job['paymentNames'])]); }
                if (!empty($job['sources']['shipping'])) { self::item($job, 'shipping_method_history', 'history', 'Shipping methods observed in order history', 'Historical methods, not a guarantee of current availability: ' . wp_json_encode(array_keys($job['shippingNames'])), ['version' => 1, 'names' => array_keys($job['shippingNames'])]); }
                unset($job['paymentNames'], $job['shippingNames']);
                global $wpdb;
                $lengths = $wpdb->get_col($wpdb->prepare("SELECT OCTET_LENGTH(payload) FROM {$wpdb->prefix}airep24_sync_items WHERE run_id = %s ORDER BY ordinal", $job['id']));
                $chunks = []; $count = 0; $bytes = 0;
                foreach ($lengths as $length) {
                    if ((int) $length > 6 * 1024 * 1024) { throw new RuntimeException('A product record exceeds the service request limit. Contact AiRep24 support; the current knowledge is unchanged.'); }
                    if ($count && ($count === 100 || $bytes + (int) $length > 4 * 1024 * 1024)) { $chunks[] = $count; $count = 0; $bytes = 0; }
                    $count++; $bytes += (int) $length;
                }
                if ($count) { $chunks[] = $count; } $job['chunkSizes'] = $chunks;
                $job['status'] = 'uploading'; $job['stage'] = 'begin';
            } elseif ($job['stage'] === 'begin') {
                $r = $client->request('POST', '/imports', ['id' => $job['id'], 'expectedItems' => $job['count'], 'expectedChunks' => count($job['chunkSizes']), 'stats' => array_merge($job['counts'], ['items' => $job['count'], 'ordersScanned' => $job['ordersScanned']])]);
                if (is_wp_error($r)) { throw new RuntimeException($r->get_error_message()); }
                $job['remote_started'] = true; $job['stage'] = 'upload';
            } elseif ($job['stage'] === 'upload') {
                global $wpdb;
                $rows = $wpdb->get_col($wpdb->prepare("SELECT payload FROM {$wpdb->prefix}airep24_sync_items WHERE run_id = %s AND ordinal >= %d ORDER BY ordinal LIMIT %d", $job['id'], $job['uploaded'], $job['chunkSizes'][$job['chunk']] ?? 100));
                if ($rows) {
                    $r = $client->request('PUT', '/imports/' . rawurlencode($job['id']) . '/chunks/' . $job['chunk'], ['startOrdinal' => $job['uploaded'], 'items' => array_map(static function ($row) { return json_decode($row, true); }, $rows)]);
                    if (is_wp_error($r)) { throw new RuntimeException($r->get_error_message()); }
                    $job['uploaded'] += count($rows); $job['chunk']++;
                }
                if ($job['uploaded'] === $job['count']) { $job['stage'] = 'commit'; }
            } elseif ($job['stage'] === 'commit') {
                $r = $client->request('POST', '/imports/' . rawurlencode($job['id']) . '/commit', [], 90);
                if (is_wp_error($r)) { throw new RuntimeException($r->get_error_message()); }
                global $wpdb; $wpdb->delete($wpdb->prefix . 'airep24_sync_items', ['run_id' => $job['id']]);
                AiRep24Woo_Delta_Sync::discard_before($job['localStartedAt']);
                $job['status'] = 'completed'; $job['finishedAt'] = gmdate('c');
            }
            $job['attempts'] = 0; unset($job['error']); update_option(self::JOB, $job, false);
            if ($job['status'] !== 'completed') { self::schedule(); }
            elseif (get_option('airep24woo_sync_dirty')) { self::automatic_start(); }
        } catch (Throwable $e) {
            // Retry the same bounded step from its last persisted boundary.
            // Partial local writes must not create duplicate identities/ordinals.
            global $wpdb;
            if (!empty($checkpoint['id'])) { $wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->prefix}airep24_sync_items WHERE run_id = %s AND ordinal >= %d", $checkpoint['id'], $checkpoint['count'])); }
            $job = $checkpoint;
            $job['attempts'] = ($job['attempts'] ?? 0) + 1; $job['error'] = sanitize_text_field($e->getMessage());
            if ($job['attempts'] >= 5) { $job['status'] = 'failed'; }
            update_option(self::JOB, $job, false); if ($job['status'] !== 'failed') { self::schedule(min(120, 10 * $job['attempts'])); }
        } finally { delete_option('airep24woo_sync_lock'); }
    }
    public static function product_payload($product)
    {
        $categories = self::term_names($product->get_id(), 'product_cat');
        $images = [];
        $image_id = $product->get_image_id();
        if ($image_id) {
            $images[] = wp_get_attachment_url($image_id);
        }
        foreach ($product->get_gallery_image_ids() as $gallery_id) {
            $images[] = wp_get_attachment_url($gallery_id);
        }

        $attributes = [];
        foreach ($product->get_attributes() as $attribute) {
            if (!$attribute->get_visible() && !$attribute->get_variation()) { continue; }
            $name = wc_attribute_label($attribute->get_name());
            $values = [];
            if ($attribute->is_taxonomy()) {
                $values = wc_get_product_terms($product->get_id(), $attribute->get_name(), ['fields' => 'names']);
                if (is_wp_error($values)) { throw new RuntimeException('Could not read public product attributes.'); }
            } else {
                $values = $attribute->get_options();
            }
            $attributes[] = [
                'name' => $name,
                'values' => array_values(array_filter(array_map('strval', is_array($values) ? $values : []))),
                'visible' => (bool) $attribute->get_visible(),
                'variation' => (bool) $attribute->get_variation(),
            ];
        }

        $variant_data = [];
        if ($product->is_type('variable')) {
            foreach ($product->get_children() as $variation_id) {
                $variation = wc_get_product($variation_id);
                if (!$variation || $variation->get_status() !== 'publish') {
                    continue;
                }
                $variant_data[] = [
                    'id' => (string) $variation->get_id(),
                    'numericId' => (string) $variation->get_id(),
                    'sku' => $variation->get_sku(),
                    'price' => $variation->get_price(),
                    'regularPrice' => $variation->get_regular_price(),
                    'salePrice' => $variation->get_sale_price(),
                    'stockStatus' => $variation->get_stock_status(),
                    'attributes' => $variation->get_attributes(),
                    'description' => wp_strip_all_tags($variation->get_description()),
                    'weight' => $variation->get_weight(),
                    'dimensions' => ['length' => $variation->get_length(), 'width' => $variation->get_width(), 'height' => $variation->get_height()],
                ];
            }
        }

        $public_meta = [];
        foreach ($product->get_meta_data() as $meta) {
            $data = $meta->get_data(); $key = (string) $data['key'];
            if (is_protected_meta($key, 'post') || preg_match('/password|secret|token|api[_-]?key/i', $key)) { continue; }
            if (is_scalar($data['value']) || is_array($data['value'])) { $public_meta[$key] = $data['value']; }
        }
        $option_values = []; foreach ($attributes as $attribute) { $option_values[$attribute['name']] = $attribute['values']; }
        return [
            'publicMetafields' => $public_meta,
            'options' => array_map(static function ($a) { return ['name' => $a['name'], 'values' => $a['values']]; }, $attributes),
            'optionValues' => $option_values,
            'id' => (string) $product->get_id(),
            'type' => $product->get_type(),
            'name' => $product->get_name(),
            'url' => get_permalink($product->get_id()),
            'status' => $product->get_status(),
            'sku' => $product->get_sku(),
            'price' => $product->get_price(),
            'regularPrice' => $product->get_regular_price(),
            'salePrice' => $product->get_sale_price(),
            'stockStatus' => $product->get_stock_status(),
            'inventoryTotal' => $product->managing_stock() ? (int) $product->get_stock_quantity() : null,
            'weight' => $product->get_weight(),
            'dimensions' => [
                'length' => $product->get_length(),
                'width' => $product->get_width(),
                'height' => $product->get_height(),
            ],
            'description' => wp_strip_all_tags($product->get_description()),
            'shortDescription' => wp_strip_all_tags($product->get_short_description()),
            'categories' => is_array($categories) ? $categories : [],
            'tags' => self::term_names($product->get_id(), 'product_tag'),
            'brands' => taxonomy_exists('product_brand') ? self::term_names($product->get_id(), 'product_brand') : [],
            'purchasable' => $product->is_purchasable(),
            'backorders' => $product->get_backorders(),
            'soldIndividually' => $product->is_sold_individually(),
            'virtual' => $product->is_virtual(),
            'downloadable' => $product->is_downloadable(),
            'shippingClass' => $product->get_shipping_class(),
            'averageRating' => $product->get_average_rating(),
            'reviewCount' => $product->get_review_count(),
            'groupedProductIds' => $product->is_type('grouped') ? $product->get_children() : [],
            'upsellProductIds' => $product->get_upsell_ids(),
            'crossSellProductIds' => $product->get_cross_sell_ids(),
            'externalProductUrl' => $product->is_type('external') ? $product->get_product_url() : '',
            'saleFrom' => $product->get_date_on_sale_from() ? $product->get_date_on_sale_from()->date('c') : null,
            'saleUntil' => $product->get_date_on_sale_to() ? $product->get_date_on_sale_to()->date('c') : null,
            'images' => array_values(array_filter($images)),
            'image' => $images[0] ?? '',
            'featuredImage' => $images[0] ?? '',
            'attributes' => $attributes,
            'variantData' => $variant_data,
            'firstVariantId' => (string) ($variant_data[0]['id'] ?? $product->get_id()),
            'firstAvailableVariantId' => (string) (array_values(array_filter($variant_data, static function ($v) { return $v['stockStatus'] === 'instock'; }))[0]['id'] ?? ($product->is_in_stock() && !$product->is_type('variable') ? $product->get_id() : '')),
        ];
    }

    private static function term_names($id, $taxonomy) {
        $terms = wp_get_post_terms($id, $taxonomy, ['fields' => 'names']);
        if (is_wp_error($terms)) { throw new RuntimeException('Could not read public product taxonomy.'); }
        return array_values($terms);
    }

    private static function shipping_payload()
    {
        if (!class_exists('WC_Shipping_Zones')) {
            return [];
        }
        $zones = WC_Shipping_Zones::get_zones();
        $zones[] = [
            'zone_id' => 0,
            'zone_name' => __('Rest of the world', 'airep24-for-woocommerce'),
            'shipping_methods' => WC_Shipping_Zones::get_zone(0)->get_shipping_methods(),
        ];
        return array_map(static function ($zone) {
            $methods = [];
            foreach ($zone['shipping_methods'] as $method) {
                if ($method->enabled !== 'yes') { continue; }
                $methods[] = [
                    'id' => $method->id,
                    'title' => $method->get_title(),
                    'enabled' => $method->enabled,
                    'cost' => (string) $method->get_option('cost', ''),
                    'minimumAmount' => (string) $method->get_option('min_amount', ''),
                    'requires' => (string) $method->get_option('requires', ''),
                ];
            }
            return [
                'id' => (string) $zone['zone_id'],
                'name' => $zone['zone_name'],
                'locations' => array_map(static function ($location) { return ['type' => $location->type, 'code' => $location->code]; }, WC_Shipping_Zones::get_zone($zone['zone_id'])->get_zone_locations()),
                'currency' => get_woocommerce_currency(),
                'methods' => $methods,
            ];
        }, $zones);
    }

    private static function payment_payload()
    {
        if (!function_exists('WC') || !WC()->payment_gateways()) {
            return [];
        }
        $gateways = WC()->payment_gateways()->payment_gateways();
        return array_map(static function ($gateway) {
            return [
                'id' => $gateway->id,
                'title' => $gateway->get_title(),
                'description' => wp_strip_all_tags($gateway->get_description()),
                'enabled' => $gateway->enabled,
            ];
        }, array_values(array_filter($gateways, static function ($g) { return $g->enabled === 'yes'; })));
    }

    private static function tax_payload()
    {
        if (!class_exists('WC_Tax')) {
            return [];
        }
        return [
            'pricesIncludeTax' => wc_prices_include_tax(),
            'taxDisplayShop' => get_option('woocommerce_tax_display_shop'),
            'taxDisplayCart' => get_option('woocommerce_tax_display_cart'),
        ];
    }

}
