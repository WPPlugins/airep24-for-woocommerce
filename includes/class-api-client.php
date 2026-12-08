<?php
if (!defined('ABSPATH')) { exit; }

final class AiRep24Woo_API_Client {
    private static function encode($body) {
        // WP REST decodes {} into []. Restore known object fields before sending
        // typed JSON to Core; empty cart/preferences/meta must remain objects.
        $normalize = static function ($value, $key = '') use (&$normalize) {
            if (is_array($value)) {
                if (!$value && in_array($key, ['args','memory','preferences','cart','page','meta','attributes','stats','taxes','persona','widget','dataSources'], true)) { return (object) []; }
                foreach ($value as $k => $v) { $value[$k] = $normalize($v, (string) $k); }
            } elseif (is_object($value)) {
                foreach ($value as $k => $v) { $value->$k = $normalize($v, (string) $k); }
            }
            return $value;
        };
        return wp_json_encode($normalize($body));
    }
    public function request($method, $path, $body = null, $timeout = 45) {
        $settings = AiRep24Woo_Settings::get();
        // The service endpoint is fixed; merchant settings cannot redirect the bearer token.
        $args = ['method' => $method, 'timeout' => $timeout, 'redirection' => 0, 'headers' => [
            'Accept' => 'application/json', 'Content-Type' => 'application/json',
            'X-AiRep24-Site' => $settings['bot_key'],
            'Authorization' => 'Bearer ' . $settings['connection_token'],
        ]];
        if ($body !== null) { $args['body'] = self::encode($body); }
        $response = wp_remote_request('https://web.airep24.com/v1/woocommerce' . $path, $args);
        if (is_wp_error($response)) { return $response; }
        $code = wp_remote_retrieve_response_code($response);
        $raw = wp_remote_retrieve_body($response);
        $decoded = json_decode($raw, true);
        if ($code < 200 || $code >= 300) {
            /* translators: %d: HTTP status code returned by the hosted AiRep24 service. */
            return new WP_Error('airep24_service', sprintf(__('AiRep24 service returned HTTP %d. Please retry.', 'airep24-for-woocommerce'), $code), ['status' => $code]);
        }
        return is_array($decoded) ? $decoded : new WP_Error('airep24_response', __('Invalid response from AiRep24.', 'airep24-for-woocommerce'));
    }
    public function console($operation, array $args = []) {
        return $this->request('POST', '/admin', ['operation' => $operation, 'args' => (object) $args]);
    }
    public function storefront($operation, array $args) {
        // Chat is buffered by Core's public gateway, matching the Shopify transport.
        return $this->request('POST', '/storefront', ['operation' => $operation, 'args' => (object) $args], 60);
    }
    public function chat(array $args) {
        $s = AiRep24Woo_Settings::get();
        $response = wp_remote_post('https://web.airep24.com/v1/woocommerce/storefront', [
            'timeout' => 65, 'redirection' => 0, 'headers' => ['Content-Type' => 'application/json', 'Authorization' => 'Bearer ' . $s['connection_token'], 'X-AiRep24-Site' => $s['bot_key']],
            'body' => self::encode(['operation' => 'chat', 'args' => $args]),
        ]);
        if (is_wp_error($response)) { return $response; }
        if (wp_remote_retrieve_response_code($response) !== 200) { return new WP_Error('airep24_chat', __('Assistant unavailable. Please retry.', 'airep24-for-woocommerce'), ['status' => wp_remote_retrieve_response_code($response)]); }
        return wp_remote_retrieve_body($response);
    }
}
