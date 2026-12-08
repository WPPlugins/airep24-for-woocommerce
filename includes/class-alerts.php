<?php
if (!defined('ABSPATH')) { exit; }
/** Explicit opt-in, confirmed email, one notification after an observed change. */
final class AiRep24Woo_Alerts {
    const HOOK = 'airep24woo_check_alerts';
    public static function install() {
        global $wpdb; require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        dbDelta("CREATE TABLE {$wpdb->prefix}airep24_alerts (
            id varchar(36) NOT NULL,
            identity_hash varchar(64) NOT NULL,
            visitor_id varchar(80) NOT NULL,
            email_hash varchar(64) NOT NULL,
            email_cipher text NOT NULL,
            product_id bigint unsigned NOT NULL,
            kind varchar(12) NOT NULL,
            locale varchar(10) NOT NULL DEFAULT 'en',
            baseline_price decimal(24,8) NOT NULL DEFAULT 0,
            baseline_available tinyint NOT NULL DEFAULT 0,
            token_hash varchar(64) NOT NULL,
            status varchar(12) NOT NULL DEFAULT 'pending',
            created_at datetime NOT NULL,
            confirmed_at datetime NULL,
            sent_at datetime NULL,
            lease_until datetime NULL,
            attempts int NOT NULL DEFAULT 0,
            PRIMARY KEY  (id),
            UNIQUE KEY identity_hash (identity_hash),
            KEY status_product (status,product_id),
            KEY visitor_id (visitor_id)
        ) " . $wpdb->get_charset_collate() . ';');
    }
    public static function init() {
        add_action('rest_api_init', static function () {
            register_rest_route('airep24/v1', '/alerts/(?P<action>confirm|unsubscribe)', ['methods' => 'GET', 'permission_callback' => '__return_true', 'callback' => [__CLASS__, 'confirmation']]);
        });
        add_action(self::HOOK, [__CLASS__, 'check']);
        add_action('woocommerce_after_single_product_summary', [__CLASS__, 'product_form'], 15);
        add_filter('cron_schedules', static function ($schedules) { $schedules['airep24_quarter_hour'] = ['interval' => 15 * MINUTE_IN_SECONDS, 'display' => __('Every 15 minutes', 'airep24-for-woocommerce')]; return $schedules; });
        $event = wp_get_scheduled_event(self::HOOK);
        if ($event && $event->schedule !== 'airep24_quarter_hour') { wp_clear_scheduled_hook(self::HOOK); }
        if (!wp_next_scheduled(self::HOOK)) { wp_schedule_event(time() + 5 * MINUTE_IN_SECONDS, 'airep24_quarter_hour', self::HOOK); }
        add_filter('wp_privacy_personal_data_exporters', [__CLASS__, 'exporter']);
        add_filter('wp_privacy_personal_data_erasers', [__CLASS__, 'eraser']);
    }
    public static function status() {
        global $wpdb;
        $rows = $wpdb->get_results($wpdb->prepare('SELECT status, COUNT(*) AS total FROM %i GROUP BY status', $wpdb->prefix . 'airep24_alerts'), ARRAY_A);
        $counts = []; foreach ((array) $rows as $row) { $counts[$row['status']] = (int) $row['total']; }
        $failed = (int) $wpdb->get_var($wpdb->prepare('SELECT COUNT(*) FROM %i WHERE status = %s OR (status = %s AND attempts >= 5)', $wpdb->prefix . 'airep24_alerts', 'failed', 'active'));
        return ['counts' => $counts, 'failed' => $failed, 'lastCheck' => get_option('airep24woo_alerts_last_check', ''), 'nextCheck' => wp_next_scheduled(self::HOOK) ?: null, 'intervalSeconds' => 15 * MINUTE_IN_SECONDS, 'cronDisabled' => defined('DISABLE_WP_CRON') && DISABLE_WP_CRON, 'transport' => 'wp_mail', 'deliveryConfirmed' => false];
    }
    private static function hash_email($email) { return hash_hmac('sha256', strtolower($email), wp_salt('auth')); }
    private static function encrypt($email) {
        $iv = random_bytes(12); $tag = ''; $cipher = openssl_encrypt($email, 'aes-256-gcm', hash('sha256', wp_salt('secure_auth'), true), OPENSSL_RAW_DATA, $iv, $tag);
        if ($cipher === false) { throw new RuntimeException('Could not protect email address.'); }
        return base64_encode($iv . $tag . $cipher);
    }
    private static function decrypt($cipher) {
        $raw = base64_decode($cipher, true); if (!$raw || strlen($raw) < 29) { return ''; }
        return openssl_decrypt(substr($raw, 28), 'aes-256-gcm', hash('sha256', wp_salt('secure_auth'), true), OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16)) ?: '';
    }
    private static function text($key, $locale) {
        $all = [
            'confirm_subject' => ['en' => 'Confirm your product alert', 'ru' => 'Подтвердите уведомление о товаре'],
            'confirm' => ['en' => 'Confirm this email address to receive one alert when your selected product changes:', 'ru' => 'Подтвердите адрес, чтобы получить одно уведомление об изменении товара:'],
            'ignore' => ['en' => 'If you did not request this, ignore this message. No alert is active until you confirm.', 'ru' => 'Если вы не запрашивали уведомление, проигнорируйте письмо. Без подтверждения оно не активируется.'],
            'price_subject' => ['en' => 'A product you follow has dropped in price', 'ru' => 'Цена товара снизилась'],
            'restock_subject' => ['en' => 'A product you follow is back in stock', 'ru' => 'Товар снова в наличии'],
            'unsubscribe' => ['en' => 'Unsubscribe', 'ru' => 'Отписаться'],
        ];
        return $all[$key][$locale] ?? $all[$key]['en'];
    }
    public static function subscribe($args, $identity) {
        global $wpdb;
        if (empty($args['consent'])) { return new WP_Error('consent_required', 'Consent is required.', ['status' => 400]); }
        $email = sanitize_email($args['email'] ?? ''); $kind = $args['kind'] ?? '';
        if (!is_email($email) || !in_array($kind, ['price','restock'], true)) { return new WP_Error('invalid_alert', 'Choose a valid email and alert type.', ['status' => 400]); }
        $p = wc_get_product(absint($args['variantId'] ?? 0));
        if (!AiRep24Woo_Settings::public_product($p) || $p->is_type('variable')) { return new WP_Error('product', 'Choose a product option.', ['status' => 400]); }
        if ($kind === 'restock' && $p->is_in_stock()) { return new WP_Error('already_available', 'Already available.', ['status' => 409]); }
        $eh = self::hash_email($email); $identity_hash = hash('sha256', $eh . ':' . $p->get_id() . ':' . $kind);
        $key = 'airep24_alert_email_' . $eh; $attempts = (int) get_transient($key);
        if ($attempts >= 3) { return new WP_Error('too_many_requests', 'Please wait before requesting another confirmation.', ['status' => 429]); }
        set_transient($key, $attempts + 1, DAY_IN_SECONDS);
        $token = bin2hex(random_bytes(32)); $id = wp_generate_uuid4(); $locale = substr(sanitize_key($args['locale'] ?? 'en'), 0, 2);
        $existing = $wpdb->get_row($wpdb->prepare("SELECT id,status FROM {$wpdb->prefix}airep24_alerts WHERE identity_hash = %s", $identity_hash), ARRAY_A);
        if ($existing && $existing['status'] === 'active') { return ['ok' => true]; }
        if ($existing) { $id = $existing['id']; }
        $row = ['id' => $id, 'identity_hash' => $identity_hash, 'visitor_id' => $identity['visitorId'], 'email_hash' => $eh, 'email_cipher' => self::encrypt($email), 'product_id' => $p->get_id(), 'kind' => $kind, 'locale' => $locale, 'baseline_price' => $p->get_price(), 'baseline_available' => $p->is_in_stock() ? 1 : 0, 'token_hash' => hash('sha256', $token), 'status' => 'pending', 'created_at' => gmdate('Y-m-d H:i:s')];
        if (!$wpdb->replace($wpdb->prefix . 'airep24_alerts', $row)) { return new WP_Error('storage', 'Could not save alert.', ['status' => 500]); }
        $url = add_query_arg(['id' => $id, 'token' => $token], rest_url('airep24/v1/alerts/confirm'));
        $message = self::text('confirm', $locale) . "\n\n" . $p->get_name() . "\n" . $url . "\n\n" . self::text('ignore', $locale);
        if (!wp_mail($email, '[' . wp_specialchars_decode(get_bloginfo('name'), ENT_QUOTES) . '] ' . self::text('confirm_subject', $locale), $message)) { $wpdb->delete($wpdb->prefix . 'airep24_alerts', ['id' => $id]); return new WP_Error('delivery', 'Confirmation email could not be sent.', ['status' => 503]); }
        return ['ok' => true];
    }
    public static function confirmation($request) {
        global $wpdb; $id = sanitize_text_field($request->get_param('id')); $token = (string) $request->get_param('token');
        if (!preg_match('/^[a-f0-9]{64}$/', $token)) { return new WP_Error('link', 'Invalid link.', ['status' => 400]); }
        $row = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}airep24_alerts WHERE id = %s", $id), ARRAY_A);
        if (!$row || !hash_equals($row['token_hash'], hash('sha256', $token))) { return new WP_Error('link', 'Invalid or expired link.', ['status' => 404]); }
        if ($request['action'] === 'unsubscribe') { $wpdb->delete($wpdb->prefix . 'airep24_alerts', ['id' => $id]); return ['ok' => true, 'message' => 'You have been unsubscribed.']; }
        if ($row['status'] !== 'pending') { return ['ok' => true, 'message' => 'This link has already been used.']; }
        if (strtotime($row['created_at'] . ' UTC') < time() - 2 * DAY_IN_SECONDS) { return new WP_Error('expired', 'Confirmation expired. Request a new alert.', ['status' => 410]); }
        $wpdb->update($wpdb->prefix . 'airep24_alerts', ['status' => 'active', 'confirmed_at' => gmdate('Y-m-d H:i:s')], ['id' => $id, 'status' => 'pending']);
        return ['ok' => true, 'message' => 'Your product alert is confirmed. You will receive one email after the selected change.'];
    }
    public static function check() {
        global $wpdb; $table = $wpdb->prefix . 'airep24_alerts';
        update_option('airep24woo_alerts_last_check', gmdate('c'), false);
        // A crashed SMTP attempt is ambiguous: never automatically send it a second time.
        $wpdb->query($wpdb->prepare("UPDATE %i SET status = %s WHERE status = %s AND lease_until < UTC_TIMESTAMP()", $table, 'unknown', 'sending'));
        $wpdb->query($wpdb->prepare('UPDATE %i SET status = %s WHERE status = %s AND attempts >= 5', $table, 'failed', 'active'));
        // Retention for unconfirmed and completed requests; active alerts expire after 90 days.
        $wpdb->query($wpdb->prepare("DELETE FROM %i WHERE (status = 'pending' AND created_at < UTC_TIMESTAMP() - INTERVAL 2 DAY) OR (status = 'sent' AND sent_at < UTC_TIMESTAMP() - INTERVAL 30 DAY) OR created_at < UTC_TIMESTAMP() - INTERVAL 90 DAY", $table));
        $rows = $wpdb->get_results($wpdb->prepare("SELECT * FROM %i WHERE status = 'active' AND attempts < 5 AND (lease_until IS NULL OR lease_until < UTC_TIMESTAMP()) ORDER BY COALESCE(lease_until,created_at) ASC LIMIT 100", $table), ARRAY_A);
        foreach ($rows as $row) {
            $p = wc_get_product($row['product_id']);
            if (!AiRep24Woo_Settings::public_product($p)) { $wpdb->delete($table, ['id' => $row['id']]); continue; }
            $changed = $row['kind'] === 'price' ? is_numeric($p->get_price()) && (float) $p->get_price() < (float) $row['baseline_price'] : $p->is_in_stock() && !$row['baseline_available'];
            if (!$changed) { $wpdb->update($table, ['lease_until' => gmdate('Y-m-d H:i:s', time() + 15 * MINUTE_IN_SECONDS)], ['id' => $row['id']]); continue; }
            $claimed = $wpdb->query($wpdb->prepare("UPDATE %i SET status = 'sending', lease_until = UTC_TIMESTAMP() + INTERVAL 10 MINUTE, attempts = attempts + 1 WHERE id = %s AND status = 'active' AND attempts < 5 AND (lease_until IS NULL OR lease_until < UTC_TIMESTAMP())", $table, $row['id']));
            if (!$claimed) { continue; }
            // Rotate the token for the unsubscribe link; the confirmation token is never stored in plaintext.
            $token = bin2hex(random_bytes(32));
            if ($wpdb->update($table, ['token_hash' => hash('sha256', $token)], ['id' => $row['id']]) === false) { $wpdb->update($table, ['status' => 'active'], ['id' => $row['id']]); continue; }
            $unsubscribe = add_query_arg(['id' => $row['id'], 'token' => $token], rest_url('airep24/v1/alerts/unsubscribe'));
            $email = self::decrypt($row['email_cipher']); $locale = $row['locale'];
            $body = $p->get_name() . "\n" . wp_strip_all_tags(wc_price(wc_get_price_to_display($p))) . " " . get_woocommerce_currency() . "\n" . get_permalink($p->get_parent_id() ?: $p->get_id()) . "\n\n" . self::text('unsubscribe', $locale) . ': ' . $unsubscribe;
            try {
                $accepted = $email && wp_mail($email, '[' . wp_specialchars_decode(get_bloginfo('name'), ENT_QUOTES) . '] ' . self::text($row['kind'] . '_subject', $locale), $body);
                if ($accepted) { $wpdb->update($table, ['status' => 'sent', 'sent_at' => gmdate('Y-m-d H:i:s')], ['id' => $row['id']]); }
                else { $wpdb->update($table, ['status' => ((int) $row['attempts'] + 1 >= 5) ? 'failed' : 'active'], ['id' => $row['id']]); }
            } catch (Throwable $error) {
                $wpdb->update($table, ['status' => 'unknown'], ['id' => $row['id']]);
            }
        }
    }
    public static function product_form() {
        global $product;
        if (!AiRep24Woo_Settings::public_product($product)) { return; }
        $items = $product->is_type('variable') ? array_map('wc_get_product', $product->get_children()) : [$product];
        $items = array_filter($items, [AiRep24Woo_Settings::class, 'public_product']);
        if (!$items) { return; }
        wp_enqueue_script('airep24woo-local-alerts', AIREP24WOO_URL . 'assets/product-alerts.js', [], AIREP24WOO_VERSION, true);
        ?>
        <details class="airep24-local-alerts">
            <summary><?php esc_html_e('Get a product alert', 'airep24-for-woocommerce'); ?></summary>
            <form data-airep24-alerts data-session="<?php echo esc_url(rest_url('airep24/v1/product-alerts/session')); ?>" data-endpoint="<?php echo esc_url(rest_url('airep24/v1/product-alerts')); ?>">
                <p><label><?php esc_html_e('Product option', 'airep24-for-woocommerce'); ?>
                    <select name="variantId" required>
                        <?php foreach ($items as $item) { ?>
                            <option value="<?php echo esc_attr($item->get_id()); ?>" data-available="<?php echo $item->is_in_stock() ? '1' : '0'; ?>"><?php echo esc_html($item->get_name()); ?></option>
                        <?php } ?>
                    </select>
                </label></p>
                <p><label><?php esc_html_e('Notify me when', 'airep24-for-woocommerce'); ?>
                    <select name="kind"><option value="price"><?php esc_html_e('The price drops', 'airep24-for-woocommerce'); ?></option><option value="restock"><?php esc_html_e('Back in stock', 'airep24-for-woocommerce'); ?></option></select>
                </label></p>
                <p><label><?php esc_html_e('Email', 'airep24-for-woocommerce'); ?> <input name="email" type="email" required maxlength="254" autocomplete="email"></label></p>
                <p><label><input type="checkbox" name="consent" required> <?php esc_html_e('Send me one email about this product change. I can unsubscribe at any time.', 'airep24-for-woocommerce'); ?></label></p>
                <input type="hidden" name="locale" value="<?php echo esc_attr(get_locale()); ?>">
                <button type="submit"><?php esc_html_e('Request alert', 'airep24-for-woocommerce'); ?></button>
                <p role="status" data-success="<?php esc_attr_e('Check your email to confirm the alert.', 'airep24-for-woocommerce'); ?>" data-error="<?php esc_attr_e('The alert could not be requested. Please try again.', 'airep24-for-woocommerce'); ?>"></p>
            </form>
        </details>
        <?php
    }
    public static function forget($visitor) { global $wpdb; $wpdb->delete($wpdb->prefix . 'airep24_alerts', ['visitor_id' => $visitor]); }
    public static function exporter($exporters) { $exporters['airep24woo-alerts'] = ['exporter_friendly_name' => 'AiRep24 product alerts', 'callback' => static function ($email, $page = 1) {
        global $wpdb; $rows = $wpdb->get_results($wpdb->prepare("SELECT id,product_id,kind,status,created_at FROM {$wpdb->prefix}airep24_alerts WHERE email_hash = %s ORDER BY id LIMIT 100 OFFSET %d", self::hash_email($email), ($page - 1) * 100), ARRAY_A);
        return ['data' => array_map(static function ($r) { return ['group_id' => 'airep24woo-alerts', 'group_label' => 'Product alerts', 'item_id' => $r['id'], 'data' => array_map(static function ($k, $v) { return ['name' => $k, 'value' => $v]; }, array_keys($r), array_values($r))]; }, $rows), 'done' => count($rows) < 100];
    }]; return $exporters; }
    public static function eraser($erasers) { $erasers['airep24woo-alerts'] = ['eraser_friendly_name' => 'AiRep24 product alerts', 'callback' => static function ($email) { global $wpdb; $n = $wpdb->delete($wpdb->prefix . 'airep24_alerts', ['email_hash' => self::hash_email($email)]); return ['items_removed' => (bool) $n, 'items_retained' => false, 'messages' => [], 'done' => true]; }]; return $erasers; }
}
