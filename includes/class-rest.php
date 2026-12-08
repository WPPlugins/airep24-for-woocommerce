<?php
if (!defined('ABSPATH')) { exit; }

final class AiRep24Woo_REST {
    public static function init() {
        add_action('rest_api_init', [__CLASS__, 'routes']);
        add_filter('rest_pre_serve_request', [__CLASS__, 'serve_chat'], 10, 4);
    }
    public static function routes() {
        register_rest_route('airep24/v1', '/product-alerts/session', ['methods' => 'GET', 'permission_callback' => [__CLASS__, 'local_alert_session_allowed'], 'callback' => [__CLASS__, 'local_alert_session']]);
        register_rest_route('airep24/v1', '/product-alerts', ['methods' => 'POST', 'permission_callback' => static function ($request) { $request->set_param('operation', 'alerts'); return self::storefront_allowed($request); }, 'callback' => static function ($request) { $request->set_param('operation', 'alerts'); return self::storefront($request); }]);
        register_rest_route('airep24/v1', '/ownership', ['methods' => 'GET', 'permission_callback' => '__return_true', 'callback' => [__CLASS__, 'ownership']]);
        register_rest_route('airep24/v1', '/admin', ['methods' => 'POST', 'permission_callback' => static function () { return current_user_can('manage_woocommerce'); }, 'callback' => [__CLASS__, 'admin']]);
        register_rest_route('airep24/v1', '/storefront/(?P<operation>config|chat|status|history|memory|forget|analytics|voice|cart|add|options|orders|alerts)(?:/[^/]+)?', [
            'methods' => ['GET', 'POST'], 'permission_callback' => [__CLASS__, 'storefront_allowed'], 'callback' => [__CLASS__, 'storefront'],
        ]);
    }
    public static function ownership($request) {
        $secret = get_transient('airep24woo_ownership');
        $challenge = (string) $request->get_param('challenge');
        if (!$secret || !preg_match('/^[a-f0-9]{64}$/', $challenge)) { return new WP_Error('not_found', 'Not found.', ['status' => 404]); }
        $response = new WP_REST_Response(['proof' => hash_hmac('sha256', $challenge, $secret)]);
        $response->header('Cache-Control', 'no-store'); return $response;
    }
    public static function admin($request) {
        $body = $request->get_json_params();
        $operation = isset($body['operation']) ? (string) $body['operation'] : '';
        $args = isset($body['args']) && is_array($body['args']) ? $body['args'] : [];
        $client = new AiRep24Woo_API_Client();
        if ($operation === 'connect') {
            if (empty($args['consent'])) { return new WP_Error('consent_required', __('Please allow sending the selected store data to AiRep24.', 'airep24-for-woocommerce'), ['status' => 400]); }
            $settings = AiRep24Woo_Settings::get();
            if (empty($settings['installation_id'])) { $settings['installation_id'] = wp_generate_uuid4(); AiRep24Woo_Settings::update($settings); }
            $secret = bin2hex(random_bytes(32));
            set_transient('airep24woo_ownership', $secret, 5 * MINUTE_IN_SECONDS);
            $result = $client->request('POST', '/connect', ['installationId' => $settings['installation_id'], 'store' => ['name' => get_bloginfo('name'), 'url' => home_url('/'), 'language' => get_locale(), 'currency' => get_woocommerce_currency(), 'timezone' => wp_timezone_string()], 'ownershipSecret' => $secret, 'verificationUrl' => rest_url('airep24/v1/ownership')], 60);
            delete_transient('airep24woo_ownership');
            if (is_wp_error($result)) { return $result; }
            if (empty($result['connectionToken']) || empty($result['botKey'])) { return new WP_Error('connect_failed', __('Connection could not be verified.', 'airep24-for-woocommerce')); }
            $s = AiRep24Woo_Settings::get();
            $s['connection_token'] = $result['connectionToken']; $s['bot_key'] = $result['botKey']; $s['site_id'] = $result['botKey']; $s['service_consent_at'] = gmdate('c');
            AiRep24Woo_Settings::update($s);
            return $client->console('bootstrap');
        }
        if ($operation === 'analytics') {
            return AiRep24Woo_Metrics::summary($args['days'] ?? 30);
        }
        if ($operation === 'theme.palette') { return AiRep24Woo_Site_Context::palette(); }
        if ($operation === 'diagnostics') { return AiRep24Woo_Site_Context::status(); }
        if ($operation === 'widget.visibility') { return AiRep24Woo_Site_Context::visibility(); }
        if ($operation === 'alerts.status') { return AiRep24Woo_Alerts::status(); }
        if ($operation === 'sync.settings') {
            if (!isset($args['autoSync']) || !is_bool($args['autoSync'])) { return new WP_Error('invalid_settings', 'Choose an automatic sync setting.', ['status' => 400]); }
            $settings = AiRep24Woo_Settings::get(); $was_enabled = (bool) $settings['auto_sync'];
            $settings['auto_sync'] = $args['autoSync']; AiRep24Woo_Settings::update($settings);
            if ($args['autoSync'] && !$was_enabled && AiRep24Woo_Settings::is_connected()) { AiRep24Woo_Sync::request_start(); }
            return ['autoSync' => $args['autoSync']];
        }
        if (!AiRep24Woo_Settings::is_connected()) { return new WP_Error('not_connected', __('Connect your store first.', 'airep24-for-woocommerce'), ['status' => 409]); }
        if ($operation === 'sync') { return AiRep24Woo_Sync::start(); }
        if ($operation === 'sync.status') { return AiRep24Woo_Sync::status(); }
        if ($operation === 'knowledge.audit') { return $client->console('knowledge.audit'); }
        if ($operation === 'disconnect') {
            // Explicitly disable before removing the only local credential.
            $remote = $client->console('bootstrap'); if (is_wp_error($remote)) { return $remote; }
            $disabled = $client->console('disconnect');
            if (is_wp_error($disabled)) { return $disabled; }
            AiRep24Woo_Sync::cancel(); $s = AiRep24Woo_Settings::get(); $s['connection_token'] = ''; $s['bot_key'] = ''; $s['widget_enabled'] = '0'; AiRep24Woo_Settings::update($s);
            return ['success' => true];
        }
        $allowed = ['bootstrap','settings','knowledge','knowledge.save','knowledge.delete','gaps','gaps.resolve','conversations','messages','reply','humanMode','conversation.status','memory','memory.save','memory.forget','telegram.pair','telegram.status','telegram.save','telegram.bot','telegram.botStatus','recommendations','recommendations.save','recommendations.generate','recommendations.job','recommendations.status','recommendations.delete','recommendations.products','test','voice','billing.checkout','billing.refresh','billing.cancel','analytics'];
        if (!in_array($operation, $allowed, true)) { return new WP_Error('invalid_operation', 'Invalid operation.', ['status' => 400]); }
        $result = $client->console($operation, $args);
        if ($operation === 'settings' && !is_wp_error($result)) {
            $s = AiRep24Woo_Settings::get();
            if (isset($args['widget']['enabled'])) { $s['widget_enabled'] = $args['widget']['enabled'] ? '1' : '0'; }
            if (isset($args['dataSources'])) { $s['data_sources'] = array_map('boolval', $args['dataSources']); }
            AiRep24Woo_Settings::update($s);
        }
        if ($operation === 'bootstrap' && !is_wp_error($result)) { $result['engagement'] = AiRep24Woo_Metrics::summary(30); }
        return $result;
    }
    public static function storefront_allowed($request) {
        if ($request['operation'] !== 'alerts' && !AiRep24Woo_Settings::is_connected()) { return new WP_Error('not_connected', 'Assistant is unavailable.', ['status' => 503]); }
        $origin = $request->get_header('origin');
        if ($origin && strtolower(untrailingslashit($origin)) !== strtolower(wp_parse_url(home_url(), PHP_URL_SCHEME) . '://' . wp_parse_url(home_url(), PHP_URL_HOST) . (wp_parse_url(home_url(), PHP_URL_PORT) ? ':' . wp_parse_url(home_url(), PHP_URL_PORT) : ''))) { return new WP_Error('origin', 'Invalid origin.', ['status' => 403]); }
        if ($request->get_header('sec-fetch-site') === 'cross-site') { return new WP_Error('origin', 'Invalid origin.', ['status' => 403]); }
        $op = $request['operation'];
        if ($request->get_method() === 'GET' && !in_array($op, ['config','cart','options','history','status'], true)) { return new WP_Error('method', 'POST required.', ['status' => 405]); }
        if ($op !== 'config' && !self::identity(false)) { return new WP_Error('session', 'Reload this page to start a session.', ['status' => 403]); }
        if ($request->get_method() === 'POST') {
            $identity = self::identity(false);
            if (!$identity || !hash_equals(hash_hmac('sha256', 'csrf:' . $identity['sessionId'], wp_salt('nonce')), (string) $request->get_header('x-airep24-csrf'))) { return new WP_Error('csrf', 'Invalid session token.', ['status' => 403]); }
        }
        return true;
    }
    private static function identity($create = true) {
        $name = 'airep24_' . substr(hash('sha256', home_url('/')), 0, 12);
        $raw = isset($_COOKIE[$name]) && is_string($_COOKIE[$name]) ? sanitize_text_field(wp_unslash($_COOKIE[$name])) : '';
        if (strlen($raw) > 2048) { $raw = ''; }
        $parts = explode('.', $raw);
        if (count($parts) === 3 && ctype_digit($parts[1]) && (int) $parts[1] > time() && hash_equals(hash_hmac('sha256', $parts[0] . '.' . $parts[1], wp_salt('auth')), $parts[2])) {
            $decoded = json_decode(base64_decode($parts[0], true), true);
            if (is_array($decoded) && preg_match('/^woo-[a-f0-9-]{36}$/', $decoded['sessionId'] ?? '') && preg_match('/^woo-[a-f0-9-]{36}$/', $decoded['visitorId'] ?? '')) { return $decoded; }
        }
        if (!$create) { return false; }
        $id = ['visitorId' => 'woo-' . wp_generate_uuid4(), 'sessionId' => 'woo-' . wp_generate_uuid4()];
        $value = base64_encode(wp_json_encode($id)) . '.' . (time() + 30 * DAY_IN_SECONDS);
        $value .= '.' . hash_hmac('sha256', $value, wp_salt('auth'));
        setcookie($name, $value, ['expires' => time() + 30 * DAY_IN_SECONDS, 'path' => wp_parse_url(home_url('/'), PHP_URL_PATH) ?: '/', 'secure' => is_ssl(), 'httponly' => true, 'samesite' => 'Lax']);
        $_COOKIE[$name] = $value;
        return $id;
    }
    public static function local_alert_session_allowed($request) {
        $origin = $request->get_header('origin');
        $expected = wp_parse_url(home_url(), PHP_URL_SCHEME) . '://' . wp_parse_url(home_url(), PHP_URL_HOST) . (wp_parse_url(home_url(), PHP_URL_PORT) ? ':' . wp_parse_url(home_url(), PHP_URL_PORT) : '');
        if (($origin && strtolower(untrailingslashit($origin)) !== strtolower($expected)) || $request->get_header('sec-fetch-site') === 'cross-site') { return new WP_Error('origin', 'Invalid origin.', ['status' => 403]); }
        return true;
    }
    public static function local_alert_session() {
        $identity = self::identity();
        $response = new WP_REST_Response(['csrf' => hash_hmac('sha256', 'csrf:' . $identity['sessionId'], wp_salt('nonce'))]);
        $response->header('Cache-Control', 'no-store, private');
        return $response;
    }
    private static function rate_limit($op, $identity) {
        if (!in_array($op, ['chat','voice','add','memory','alerts'], true)) { return true; }
        $key = 'airep24_rate_' . hash('sha256', ($identity['visitorId'] ?? '') . ':' . $op . ':' . gmdate('YmdHi'));
        $n = (int) get_transient($key);
        if ($n >= ($op === 'chat' ? 12 : 30)) { return false; }
        set_transient($key, $n + 1, 120); return true;
    }
    public static function storefront($request) {
        $op = (string) $request['operation']; $identity = self::identity($op === 'config');
        if (!self::rate_limit($op, $identity)) { return new WP_Error('too_many_requests', 'Please wait a moment.', ['status' => 429]); }
        $args = $request->get_method() === 'POST' ? ($request->get_json_params() ?: []) : $request->get_query_params();
        $args = is_array($args) ? $args : [];
        // IDs and account identity are always taken from the signed server cookie.
        $args['sessionId'] = $identity['sessionId']; $args['visitorId'] = $identity['visitorId']; unset($args['shopifyCustomerId'], $args['customerId'], $args['shop'], $args['botKey']);
        if ($op === 'cart' || $op === 'add') { return self::cart($op, $args); }
        if ($op === 'options') { return self::options($request->get_param('url')); }
        if ($op === 'orders') { return self::orders($args); }
        if ($op === 'alerts') { return AiRep24Woo_Alerts::subscribe($args, $identity); }
        if ($op === 'analytics') { return ['recorded' => AiRep24Woo_Metrics::record($args, $identity)]; }
        if ($op === 'forget') { AiRep24Woo_Alerts::forget($identity['visitorId']); }
        if ($op === 'chat') {
            if (!isset($args['messages']) || !is_array($args['messages']) || (isset($args['memory']) && !is_array($args['memory'])) || count($args['messages']) > 20 || strlen(wp_json_encode($args)) > 500000) { return new WP_Error('too_large', 'Message is too long.', ['status' => 413]); }
            // Order references are supplied only by the authenticated store with explicit consent.
            unset($args['memory']['recent_orders_ref']);
            if (!empty($args['memory']['order_history_consent']) && is_user_logged_in()) { $args['memory']['recent_orders_ref'] = self::orders(['consent' => true]); }
            $stream = (new AiRep24Woo_API_Client())->chat($args);
            if (is_wp_error($stream)) { return $stream; }
            $response = new WP_REST_Response(['stream' => $stream]); $response->header('X-AiRep24-Stream', '1'); return $response;
        }
        $result = (new AiRep24Woo_API_Client())->storefront($op, $args);
        if (is_wp_error($result)) { return $result; }
        if ($op === 'config') { $result['identity'] = $identity; $result['csrf'] = hash_hmac('sha256', 'csrf:' . $identity['sessionId'], wp_salt('nonce')); $result['capabilities']['productAlerts'] = true; }
        $response = new WP_REST_Response($result); $response->header('Cache-Control', 'no-store, private'); return $response;
    }
    public static function serve_chat($served, $result, $request, $server) {
        if ($result instanceof WP_REST_Response && !empty($result->get_headers()['X-AiRep24-Stream'])) {
            header('Content-Type: text/event-stream; charset=utf-8'); header('Cache-Control: no-store'); header('X-Accel-Buffering: no');
            // Core's completed SSE output is already encoded; emitting JSON would break the Shopify parser.
            echo $result->get_data()['stream']; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
            return true;
        }
        return $served;
    }
    private static function cart($op, $args) {
        if (!function_exists('WC')) { return new WP_Error('woocommerce', 'WooCommerce is unavailable.'); }
        if (WC()->cart === null) { wc_load_cart(); }
        if ($op === 'add') {
            $id = absint($args['id'] ?? 0); $quantity = max(1, min(100, absint($args['quantity'] ?? 1))); $product = wc_get_product($id);
            if (!AiRep24Woo_Settings::public_product($product) || !$product->is_purchasable() || !$product->is_in_stock()) { return new WP_Error('unavailable', 'This option is unavailable.', ['status' => 409]); }
            $parent = $product->is_type('variation') ? $product->get_parent_id() : $id;
            $variation = $product->is_type('variation') ? $id : 0;
            $attrs = $variation ? $product->get_variation_attributes() : [];
            if ($product->is_type('variable') || !$product->has_enough_stock($quantity)) { return new WP_Error('choose_options', 'Choose an available option.', ['status' => 409]); }
            try {
                if (!apply_filters('woocommerce_add_to_cart_validation', true, $parent, $quantity, $variation, $attrs) || !WC()->cart->add_to_cart($parent, $quantity, $variation, $attrs)) { return new WP_Error('cart_failed', 'Could not add this option.', ['status' => 409]); }
                WC()->cart->calculate_totals();
            } catch (Exception $e) { return new WP_Error('cart_failed', wp_strip_all_tags($e->getMessage()), ['status' => 409]); }
        }
        $items = [];
        foreach (WC()->cart->get_cart() as $item) {
            $p = $item['data']; $price = (float) wc_get_price_to_display($p);
            $parent_product = $item['variation_id'] ? wc_get_product($item['product_id']) : $p;
            $items[] = ['product_id' => $item['product_id'], 'variant_id' => $item['variation_id'] ?: $item['product_id'], 'product_title' => $parent_product ? $parent_product->get_name() : $p->get_name(), 'variant_title' => wc_get_formatted_variation($p, true, false, false), 'quantity' => $item['quantity'], 'price' => round($price * 100), 'final_price' => round($price * 100), 'line_price' => round((float) $item['line_total'] * 100), 'final_line_price' => round((float) $item['line_total'] * 100)];
        }
        $result = ['items' => $items, 'item_count' => WC()->cart->get_cart_contents_count(), 'currency' => get_woocommerce_currency(), 'total_price' => round((float) WC()->cart->get_total('edit') * 100), 'items_subtotal_price' => round((float) WC()->cart->get_subtotal() * 100)];
        if ($op === 'add') {
            ob_start(); woocommerce_mini_cart(); $mini_cart = ob_get_clean();
            $result['fragments'] = apply_filters('woocommerce_add_to_cart_fragments', ['div.widget_shopping_cart_content' => '<div class="widget_shopping_cart_content">' . $mini_cart . '</div>']);
            $result['cart_hash'] = WC()->cart->get_cart_hash();
        }
        return $result;
    }
    private static function options($url) {
        $url = esc_url_raw($url); if (wp_parse_url($url, PHP_URL_HOST) !== wp_parse_url(home_url(), PHP_URL_HOST)) { return new WP_Error('url', 'Invalid product URL.', ['status' => 400]); }
        $id = url_to_postid($url);
        // WordPress's resolver does not resolve Woo's plain ?product= permalinks.
        if (!$id || get_post_type($id) !== 'product') {
            $query = []; wp_parse_str(wp_parse_url($url, PHP_URL_QUERY) ?: '', $query);
            if (!empty($query['product']) && is_string($query['product'])) { $post = get_page_by_path(sanitize_title($query['product']), OBJECT, 'product'); $id = $post ? $post->ID : 0; }
        }
        $p = wc_get_product($id);
        if (!AiRep24Woo_Settings::public_product($p)) { return new WP_Error('not_found', 'Product not found.', ['status' => 404]); }
        $variants = [];
        foreach ($p->is_type('variable') ? $p->get_children() : [$p->get_id()] as $variant_id) {
            $v = wc_get_product($variant_id); if (!$v || $v->get_status() !== 'publish' || ($v->is_type('variation') && !$v->variation_is_visible())) { continue; }
            $variants[] = ['id' => (string) $v->get_id(), 'title' => $v->is_type('variation') ? wc_get_formatted_variation($v, true, false, false) : $v->get_name(), 'available' => $v->is_purchasable() && $v->is_in_stock(), 'price' => round((float) wc_get_price_to_display($v) * 100)];
        }
        return ['variants' => $variants, 'options' => $p->is_type('variable') ? array_keys($p->get_variation_attributes()) : []];
    }
    private static function orders($args) {
        if (empty(AiRep24Woo_Settings::get()['data_sources']['orders']) || !is_user_logged_in() || empty($args['consent'])) { return []; }
        $orders = wc_get_orders(['customer_id' => get_current_user_id(), 'limit' => 10, 'orderby' => 'date', 'order' => 'DESC']);
        return array_map(static function ($o) { return ['orderId' => (string) $o->get_id(), 'name' => '#' . $o->get_order_number(), 'processedAt' => $o->get_date_created()->date('c'), 'financialStatus' => $o->get_status(), 'fulfillmentStatus' => $o->get_status(), 'totalPrice' => $o->get_total(), 'currency' => $o->get_currency(), 'items' => array_map(static function ($i) { return ['title' => $i->get_name(), 'quantity' => $i->get_quantity(), 'productId' => (string) $i->get_product_id()]; }, array_values($o->get_items()))]; }, $orders);
    }
}
