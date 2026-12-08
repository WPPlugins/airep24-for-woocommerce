<?php
if (!defined('ABSPATH')) { exit; }

/** Public navigation and presentation only; never execute shortcodes or forms. */
final class AiRep24Woo_Site_Context {
    public static function page_html($post) {
        $source = get_permalink($post->ID);
        if (!self::public_url($source, home_url('/'))) { return ['html' => $post->post_content, 'mode' => 'stored-content']; }
        $response = wp_safe_remote_get($source, ['timeout' => 8, 'redirection' => 0, 'cookies' => [], 'limit_response_size' => 1024 * 1024, 'headers' => ['Accept' => 'text/html', 'User-Agent' => 'AiRep24Woo/' . AIREP24WOO_VERSION . ' public-page-sync']]);
        if (is_wp_error($response) || wp_remote_retrieve_response_code($response) !== 200) { return ['html' => $post->post_content, 'mode' => 'stored-content']; }
        $html = wp_remote_retrieve_body($response);
        $type = wp_remote_retrieve_header($response, 'content-type');
        if (!is_string($html) || !$html || strlen($html) >= 1024 * 1024 || stripos($type, 'text/html') === false) { return ['html' => $post->post_content, 'mode' => 'stored-content']; }
        return ['html' => $html, 'mode' => 'anonymous-public-page'];
    }
    public static function public_url($value, $base) {
        $value = trim(html_entity_decode((string) $value, ENT_QUOTES, 'UTF-8'));
        if ($value === '' || $value[0] === '#' || preg_match('/[\x00-\x20\\\\]/', $value)) { return ''; }
        if (!preg_match('~^https?://~i', $value)) {
            if (preg_match('~^(?:[a-z][a-z0-9+.-]*:|//)~i', $value)) { return ''; }
            $value = WP_Http::make_absolute_url($value, $base);
        }
        $url = wp_parse_url($value); $home = wp_parse_url(home_url('/'));
        if (!$url || isset($url['user']) || isset($url['pass']) || strtolower($url['host'] ?? '') !== strtolower($home['host'] ?? '') || ($url['scheme'] ?? '') !== ($home['scheme'] ?? '') || ($url['port'] ?? null) !== ($home['port'] ?? null)) { return ''; }
        $path = rawurldecode($url['path'] ?? '/');
        if (preg_match('~/(?:wp-admin|wp-login\.php|wp-json|view-order|order-pay|order-received|customer-logout|reset-password)(?:/|$)|(?:logout|delete|remove|unsubscribe)~i', $path)) { return ''; }
        if (!empty($url['fragment']) && !preg_match('/^[\p{L}\p{N}_-]{1,128}$/u', rawurldecode($url['fragment']))) { return ''; }
        // Permit native plain permalinks, never arbitrary query data or action parameters.
        if (!empty($url['query'])) {
            wp_parse_str($url['query'], $query);
            foreach ($query as $key => $entry) {
                if (!in_array($key, ['p','page_id','product','product_cat','product_tag','post_type'], true) || !is_string($entry) || !preg_match(in_array($key, ['p','page_id'], true) ? '/^[1-9][0-9]*$/' : '/^[a-zA-Z0-9_%.-]+$/', $entry)) { return ''; }
            }
        }
        $id = url_to_postid($value); $post = $id ? get_post($id) : null;
        if ($post && ($post->post_status !== 'publish' || $post->post_password)) { return ''; }
        return esc_url_raw($value, ['http','https']);
    }
    private static function item($label, $url, $source, $extra = []) {
        $label = trim(preg_replace('/\s+/u', ' ', wp_strip_all_tags($label)));
        if (!$label || !$url) { return null; }
        $attrs = array_merge(['platform' => 'woocommerce', 'url' => $url, 'label' => mb_substr($label, 0, 200), 'sourceUrl' => $source, 'pageUrl' => $source, 'type' => 'link', 'actionType' => 'link', 'placement' => 'page', 'safeToAutoExecute' => false], $extra);
        $attrs['type'] = $attrs['actionType'];
        $attrs['selector'] = $attrs['formSelector'] ?? ('a[href="' . str_replace('"', '', $url) . '"]');
        $attrs['actionPurpose'] = $attrs['actionType'] === 'form' ? 'contact' : 'navigation';
        return ['sourceType' => 'action_link', 'externalId' => 'woo:action:' . hash('sha256', $source . '|' . $url . '|' . wp_json_encode($extra)), 'title' => $attrs['label'], 'content' => wp_json_encode($attrs), 'attributes' => $attrs];
    }
    private static function label_text($label) {
        $copy = $label->cloneNode(true);
        foreach (['textarea','input','select','script','style'] as $tag) {
            while ($copy->getElementsByTagName($tag)->length) { $child = $copy->getElementsByTagName($tag)->item(0); $child->parentNode->removeChild($child); }
        }
        return trim(wp_strip_all_tags($copy->textContent));
    }
    public static function page_text($html) {
        $html = strip_shortcodes($html);
        if (!class_exists('DOMDocument')) { return preg_match('/<(?:form|input|textarea|select)\b/i', $html) ? '' : wp_strip_all_tags($html); }
        $doc = new DOMDocument(); $old = libxml_use_internal_errors(true);
        try { $loaded = $doc->loadHTML('<?xml encoding="UTF-8">' . $html, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING); }
        finally { libxml_clear_errors(); libxml_use_internal_errors($old); }
        return $loaded ? self::label_text($doc) : '';
    }
    public static function actions($html, $source) {
        if (!class_exists('DOMDocument')) { return []; }
        $doc = new DOMDocument(); $old = libxml_use_internal_errors(true);
        try { $loaded = $doc->loadHTML('<?xml encoding="UTF-8">' . $html, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING); }
        finally { libxml_clear_errors(); libxml_use_internal_errors($old); }
        if (!$loaded) { return []; }
        $xpath = new DOMXPath($doc); $items = [];
        foreach ($xpath->query('//a[@href][not(ancestor::script or ancestor::style or ancestor::template)]') as $link) {
            $item = self::item($link->getAttribute('aria-label') ?: $link->textContent, self::public_url($link->getAttribute('href'), $source), $source);
            if ($item) { $items[$item['externalId']] = $item; }
        }
        foreach ($xpath->query('//form[not(ancestor::template)]') as $index => $form) {
            $fields = []; $labels = [];
            foreach ($xpath->query('.//label', $form) as $label) { if ($label->getAttribute('for')) { $labels[$label->getAttribute('for')] = self::label_text($label); } }
            foreach ($xpath->query('.//input|.//select|.//textarea', $form) as $field) {
                $type = strtolower($field->getAttribute('type') ?: $field->tagName);
                if (in_array($type, ['hidden','password','file','submit','button','reset'], true) || $field->hasAttribute('hidden')) { continue; }
                $name = $field->getAttribute('name');
                if (!$name || preg_match('/token|secret|nonce|password|credit|card|cvv/i', $name)) { continue; }
                $fields[] = ['name' => sanitize_text_field($name), 'type' => sanitize_key($type), 'label' => sanitize_text_field($labels[$field->getAttribute('id')] ?? $field->getAttribute('aria-label')), 'required' => $field->hasAttribute('required')];
            }
            if (!$fields) { continue; }
            $id = $form->getAttribute('id');
            $selector = preg_match('/^[a-zA-Z][a-zA-Z0-9_-]*$/', $id) ? '#' . $id : '';
            $action = $form->getAttribute('action');
            $target = $action ? self::public_url($action, $source) : $source;
            // Describe the public page and fields, never expose a form submission URL or input values.
            $item = self::item($form->getAttribute('aria-label') ?: get_the_title(url_to_postid($source)) . ' form', $source, $source, ['actionType' => 'form', 'formSelector' => $selector, 'formIndex' => $index, 'fields' => $fields, 'submissionAllowed' => false, 'sameOriginAction' => (bool) $target]);
            if ($item) { $items[$item['externalId']] = $item; }
        }
        return array_values($items);
    }
    public static function menu_actions() {
        $items = [];
        foreach (array_unique(array_values(get_nav_menu_locations())) as $menu) {
            foreach ((array) wp_get_nav_menu_items($menu) as $entry) {
                if ($entry->type === 'post_type') { $post = get_post($entry->object_id); if (!$post || $post->post_status !== 'publish' || $post->post_password) { continue; } }
                $item = self::item($entry->title, self::public_url($entry->url, home_url('/')), home_url('/'));
                if ($item) { $items[$item['externalId']] = $item; }
            }
        }
        foreach (get_posts(['post_type' => 'wp_navigation', 'post_status' => 'publish', 'numberposts' => -1]) as $post) {
            $walk = static function ($blocks) use (&$walk, &$items) {
                foreach ($blocks as $block) {
                    if (($block['blockName'] ?? '') === 'core/navigation-link') {
                        $attrs = $block['attrs'] ?? []; $linked = !empty($attrs['id']) ? get_post($attrs['id']) : null;
                        if ($linked && ($linked->post_status !== 'publish' || $linked->post_password)) { continue; }
                        $item = self::item($attrs['label'] ?? '', self::public_url($attrs['url'] ?? '', home_url('/')), home_url('/'));
                        if ($item) { $items[$item['externalId']] = $item; }
                    }
                    $walk($block['innerBlocks'] ?? []);
                }
            };
            $walk(parse_blocks($post->post_content));
        }
        return array_values($items);
    }
    public static function palette() {
        $colors = []; $gradients = [];
        $settings = function_exists('wp_get_global_settings') ? wp_get_global_settings() : [];
        foreach (['theme','custom','default'] as $origin) {
            foreach (($settings['color']['palette'][$origin] ?? []) as $entry) {
                $color = $entry['color'] ?? '';
                if (preg_match('/^#[0-9a-f]{3}$/i', $color)) { $color = '#' . $color[1] . $color[1] . $color[2] . $color[2] . $color[3] . $color[3]; }
                $color = AiRep24Woo_Settings::sanitize_hex($color, '');
                if ($color) { $colors[$color] = ['name' => sanitize_text_field($entry['name'] ?? $entry['slug'] ?? $color), 'value' => $color]; }
            }
            foreach (($settings['color']['gradients'][$origin] ?? []) as $entry) {
                $value = AiRep24Woo_Settings::sanitize_css_color_value($entry['gradient'] ?? '', '');
                if (strpos($value, 'linear-gradient(') === 0) { $gradients[$value] = ['name' => sanitize_text_field($entry['name'] ?? 'Gradient'), 'value' => $value]; }
            }
        }
        foreach (['background_color','header_textcolor'] as $key) {
            $color = AiRep24Woo_Settings::sanitize_hex('#' . ltrim((string) get_theme_mod($key, ''), '#'), '');
            if ($color) { $colors[$color] = ['name' => $key, 'value' => $color]; }
        }
        return ['colors' => array_values($colors), 'gradients' => array_values($gradients)];
    }
    public static function status() {
        $settings = AiRep24Woo_Settings::get(); $counts = wp_count_posts('product');
        return ['connected' => AiRep24Woo_Settings::is_connected(), 'widgetEnabled' => $settings['widget_enabled'] === '1', 'autoSync' => (bool) $settings['auto_sync'], 'sources' => $settings['data_sources'], 'publicProducts' => (int) ($counts->publish ?? 0), 'privacyPolicy' => (bool) get_option('wp_page_for_privacy_policy'), 'termsPage' => (bool) get_option('woocommerce_terms_page_id'), 'sync' => AiRep24Woo_Sync::status(), 'alerts' => AiRep24Woo_Alerts::status(), 'version' => AIREP24WOO_VERSION];
    }
    public static function visibility() {
        $status = self::status();
        if (!$status['connected'] || !$status['widgetEnabled']) { return ['status' => 'disabled', 'url' => home_url('/')]; }
        $response = wp_safe_remote_get(home_url('/'), ['timeout' => 10, 'redirection' => 0, 'limit_response_size' => 1024 * 1024, 'cookies' => [], 'headers' => ['Cache-Control' => 'no-cache']]);
        if (is_wp_error($response) || wp_remote_retrieve_response_code($response) !== 200) { return ['status' => 'unverified', 'url' => home_url('/')]; }
        $html = wp_remote_retrieve_body($response);
        return ['status' => strpos($html, 'airep24-widget.js') !== false ? 'script_present' : 'script_not_found', 'url' => home_url('/'), 'version' => AIREP24WOO_VERSION];
    }
}
