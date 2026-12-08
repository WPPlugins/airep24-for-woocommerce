<?php
if (!defined('ABSPATH')) { exit; }

/** WordPress-approved device sessions; the installation credential never leaves WordPress. */
final class AiRep24Woo_Mobile {
    private static function table() { global $wpdb; return $wpdb->prefix . 'airep24woo_devices'; }
    public static function install() {
        global $wpdb;
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        $table = self::table(); $charset = $wpdb->get_charset_collate();
        dbDelta("CREATE TABLE $table (
            id char(36) NOT NULL,
            state varchar(16) NOT NULL,
            challenge varchar(64) NOT NULL DEFAULT '',
            token_hash char(64) NOT NULL DEFAULT '',
            user_id bigint(20) unsigned NOT NULL DEFAULT 0,
            binding char(64) NOT NULL,
            label varchar(80) NOT NULL DEFAULT '',
            expires_at bigint(20) unsigned NOT NULL,
            created_at bigint(20) unsigned NOT NULL,
            PRIMARY KEY (id),
            KEY expires_at (expires_at),
            KEY user_id (user_id)
        ) $charset;");
    }
    public static function init() {
        add_action('rest_api_init', [__CLASS__, 'routes']);
        add_action('airep24woo_metrics_cleanup', [__CLASS__, 'cleanup']);
        add_action('admin_menu', static function () { add_submenu_page('airep24woo', __('Mobile devices', 'airep24-for-woocommerce'), __('Mobile devices', 'airep24-for-woocommerce'), 'manage_woocommerce', 'airep24woo-mobile', [__CLASS__, 'page']); });
    }
    public static function cleanup() {
        global $wpdb; $table = self::table();
        $wpdb->query($wpdb->prepare('DELETE FROM %i WHERE expires_at < %d', $table, time()));
    }
    private static function binding() {
        $settings = AiRep24Woo_Settings::get();
        return hash('sha256', home_url('/') . '|' . $settings['installation_id'] . '|' . $settings['bot_key']);
    }
    private static function response($data, $status = 200) {
        $response = new WP_REST_Response($data, $status); $response->header('Cache-Control', 'no-store, private'); return $response;
    }
    private static function failure($code, $status) { return new WP_Error($code, __('Device connection could not be verified.', 'airep24-for-woocommerce'), ['status' => $status]); }
    public static function routes() {
        foreach (['start', 'exchange'] as $action) { register_rest_route('airep24/v1', '/mobile/' . $action, ['methods' => 'POST', 'permission_callback' => '__return_true', 'callback' => [__CLASS__, $action]]); }
        register_rest_route('airep24/v1', '/mobile/console', ['methods' => 'POST', 'permission_callback' => [__CLASS__, 'allowed'], 'callback' => [__CLASS__, 'console']]);
        register_rest_route('airep24/v1', '/mobile/session', ['methods' => 'DELETE', 'permission_callback' => [__CLASS__, 'allowed'], 'callback' => [__CLASS__, 'logout']]);
    }
    private static function throttle() {
        global $wpdb;
        // The source address is hashed, never persisted as visitor/profile knowledge.
        $ip = isset($_SERVER['REMOTE_ADDR']) ? sanitize_text_field(wp_unslash($_SERVER['REMOTE_ADDR'])) : '';
        $key = 'airep24_mobile_' . hash_hmac('sha256', $ip . ':' . gmdate('YmdHi'), wp_salt('nonce'));
        $count = (int) get_transient($key); if ($count >= 20) { return false; } set_transient($key, $count + 1, 120);
        self::cleanup();
        return true;
    }
    public static function start($request) {
        global $wpdb;
        if (!AiRep24Woo_Settings::is_connected()) { return self::failure('store_not_connected', 409); }
        if (!self::throttle()) { return self::failure('rate_limited', 429); }
        $table = self::table();
        if ((int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM %i WHERE state IN ('pending','approved')", $table)) >= 50) { return self::failure('too_many_pending_devices', 429); }
        $body = $request->get_json_params(); $challenge = $body['codeChallenge'] ?? '';
        if (!is_string($challenge) || !preg_match('/^[A-Za-z0-9_-]{43}$/', $challenge)) { return self::failure('invalid_challenge', 400); }
        $id = wp_generate_uuid4(); $label = sanitize_text_field(is_string($body['deviceName'] ?? null) ? $body['deviceName'] : 'AiRep24 iPhone');
        $saved = $wpdb->insert(self::table(), ['id' => $id, 'state' => 'pending', 'challenge' => $challenge, 'binding' => self::binding(), 'label' => wp_html_excerpt($label, 80, ''), 'expires_at' => time() + 600, 'created_at' => time()]);
        if (!$saved) { return self::failure('device_storage_unavailable', 503); }
        return self::response(['challengeId' => $id, 'approvalUrl' => add_query_arg(['page' => 'airep24woo-mobile', 'pairing' => $id], admin_url('admin.php')), 'expiresIn' => 600]);
    }
    private static function row($id) {
        global $wpdb; if (!is_string($id) || !preg_match('/^[a-f0-9-]{36}$/', $id)) { return null; }
        return $wpdb->get_row($wpdb->prepare('SELECT * FROM %i WHERE id = %s', self::table(), $id), ARRAY_A);
    }
    public static function exchange($request) {
        global $wpdb;
        if (!self::throttle()) { return self::failure('rate_limited', 429); }
        $body = $request->get_json_params(); $row = self::row($body['challengeId'] ?? ''); $verifier = $body['verifier'] ?? '';
        if (!is_string($verifier) || !preg_match('/^[A-Za-z0-9_-]{43,128}$/', $verifier)) { return self::failure('invalid_verifier', 400); }
        $challenge = rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '=');
        if (!$row || $row['expires_at'] <= time() || !hash_equals(self::binding(), $row['binding']) || !hash_equals($row['challenge'], $challenge)) { return self::failure('connection_expired', 401); }
        if ($row['state'] === 'pending') { return self::response(['pending' => true]); }
        if ($row['state'] !== 'approved' || !user_can((int) $row['user_id'], 'manage_woocommerce') || !AiRep24Woo_Settings::is_connected()) { return self::failure('device_access_denied', 403); }
        $secret = bin2hex(random_bytes(32)); $token = $row['id'] . '.' . $secret; $table = self::table();
        $saved = $wpdb->query($wpdb->prepare("UPDATE %i SET state = 'active', challenge = '', token_hash = %s, expires_at = %d WHERE id = %s AND state = 'approved' AND expires_at > %d", $table, hash('sha256', $token), time() + 30 * DAY_IN_SECONDS, $row['id'], time()));
        if ($saved !== 1) { return self::failure('connection_already_exchanged', 409); }
        return self::response(['token' => $token, 'deviceId' => $row['id'], 'storeName' => get_bloginfo('name'), 'restUrl' => rest_url('airep24/v1/mobile/'), 'expiresIn' => 30 * DAY_IN_SECONDS]);
    }
    public static function allowed($request) {
        $token = $request->get_header('x-airep24-device');
        if (!is_string($token) || !preg_match('/^([a-f0-9-]{36})\.[a-f0-9]{64}$/', $token, $parts)) { return self::failure('device_sign_in_required', 401); }
        $row = self::row($parts[1]);
        if (!$row || $row['state'] !== 'active' || $row['expires_at'] <= time() || !hash_equals(self::binding(), $row['binding']) || !hash_equals($row['token_hash'], hash('sha256', $token)) || !user_can((int) $row['user_id'], 'manage_woocommerce') || !AiRep24Woo_Settings::is_connected()) { return self::failure('device_sign_in_required', 401); }
        $request->set_param('_airep24_device', $row['id']); return true;
    }
    public static function console($request) {
        $body = $request->get_json_params();
        $allowed = ['bootstrap','settings','knowledge','knowledge.save','knowledge.delete','knowledge.audit','gaps','gaps.resolve','conversations','messages','reply','humanMode','conversation.status','memory','memory.save','memory.forget','sync','sync.status','sync.settings','diagnostics','alerts.status','theme.palette','widget.visibility','analytics','recommendations','recommendations.status','recommendations.products'];
        if (!in_array($body['operation'] ?? '', $allowed, true)) { return self::failure('mobile_operation_not_allowed', 403); }
        // A device cannot use this route to approve another device, change billing or rebind the store.
        return AiRep24Woo_REST::admin($request);
    }
    public static function logout($request) {
        global $wpdb; $wpdb->delete(self::table(), ['id' => $request->get_param('_airep24_device')]); return self::response(['success' => true]);
    }
    public static function page() {
        global $wpdb;
        if (!current_user_can('manage_woocommerce')) { wp_die(esc_html__('Access denied.', 'airep24-for-woocommerce')); }
        $notice = '';
        if (isset($_POST['airep24_mobile_action'])) {
            check_admin_referer('airep24woo_mobile');
            $id = isset($_POST['device_id']) ? sanitize_text_field(wp_unslash($_POST['device_id'])) : '';
            $row = self::row($id); $action = sanitize_key(wp_unslash($_POST['airep24_mobile_action']));
            if ($row && $action === 'approve' && $row['state'] === 'pending' && $row['expires_at'] > time() && hash_equals(self::binding(), $row['binding']) && AiRep24Woo_Settings::is_connected()) {
                $table = self::table(); $n = (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM %i WHERE user_id = %d AND state = 'active' AND expires_at > %d", $table, get_current_user_id(), time()));
                if ($n < 10) { $wpdb->update($table, ['state' => 'approved', 'user_id' => get_current_user_id()], ['id' => $id, 'state' => 'pending']); $notice = __('Approved. Return to AiRep24 on your phone.', 'airep24-for-woocommerce'); }
                else { $notice = __('Revoke an existing device before adding another.', 'airep24-for-woocommerce'); }
            } elseif ($row && in_array($action, ['reject', 'revoke'], true)) { $wpdb->delete(self::table(), ['id' => $id]); $notice = __('Device access removed.', 'airep24-for-woocommerce'); }
        }
        echo '<div class="wrap"><h1>' . esc_html__('Mobile devices', 'airep24-for-woocommerce') . '</h1>';
        if ($notice) { echo '<div class="notice notice-info"><p>' . esc_html($notice) . '</p></div>'; }
        $pairing = isset($_GET['pairing']) ? sanitize_text_field(wp_unslash($_GET['pairing'])) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
        $row = self::row($pairing);
        if ($row && $row['state'] === 'pending' && $row['expires_at'] > time() && hash_equals(self::binding(), $row['binding'])) {
            echo '<h2>' . esc_html($row['label']) . '</h2><p>' . esc_html__('Allow this device to read conversations and customer memory, reply to customers, edit assistant settings and knowledge, and request store sync? It cannot access WordPress passwords, payments or the installation key. Approve only a request you just started in AiRep24.', 'airep24-for-woocommerce') . '</p>';
            self::form($row['id'], 'approve', __('Approve device', 'airep24-for-woocommerce')); self::form($row['id'], 'reject', __('Reject', 'airep24-for-woocommerce'));
        } elseif ($pairing && !$notice) { echo '<p>' . esc_html__('This connection request has expired or was already processed.', 'airep24-for-woocommerce') . '</p>'; }
        $rows = $wpdb->get_results($wpdb->prepare("SELECT id,label,expires_at FROM %i WHERE state = 'active' AND expires_at > %d ORDER BY created_at DESC LIMIT 100", self::table(), time()), ARRAY_A);
        echo '<h2>' . esc_html__('Connected devices', 'airep24-for-woocommerce') . '</h2>';
        foreach ($rows as $device) { echo '<p><strong>' . esc_html($device['label']) . '</strong> — ' . esc_html(wp_date(get_option('date_format'), (int) $device['expires_at'])) . '</p>'; self::form($device['id'], 'revoke', __('Revoke access', 'airep24-for-woocommerce')); }
        if (!$rows) { echo '<p>' . esc_html__('No connected devices.', 'airep24-for-woocommerce') . '</p>'; }
        echo '</div>';
    }
    private static function form($id, $action, $label) {
        echo '<form method="post">'; wp_nonce_field('airep24woo_mobile'); echo '<input type="hidden" name="device_id" value="' . esc_attr($id) . '"><input type="hidden" name="airep24_mobile_action" value="' . esc_attr($action) . '">'; submit_button($label, $action === 'approve' ? 'primary' : 'secondary'); echo '</form>';
    }
}
