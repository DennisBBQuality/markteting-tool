<?php

use App\Services\ProductImageFormat;
use App\Services\ProductImageModelCatalog;

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'product_images' => [
        'driver' => env('PRODUCT_IMAGE_DRIVER', 'fake'),
        // PHP's local single-process server cannot serve polling while deferred work runs.
        'queue_connection' => env('PRODUCT_IMAGE_QUEUE_CONNECTION', env('APP_ENV') === 'local' ? 'database' : 'deferred'),
        'max_output_bytes' => 20 * 1024 * 1024,
        'openai' => [
            'api_key' => env('OPENAI_API_KEY'),
            'endpoint' => env('OPENAI_IMAGE_ENDPOINT', 'https://api.openai.com/v1/images/edits'),
            'model' => env('OPENAI_IMAGE_MODEL', ProductImageModelCatalog::PREFERRED),
            // Website format is a product requirement, not a per-server override.
            'size' => ProductImageFormat::SIZE,
            'quality' => env('OPENAI_IMAGE_QUALITY', 'high'),
            'timeout' => (int) env('OPENAI_IMAGE_TIMEOUT', 240),
        ],
    ],

    'product_content' => [
        // Match the existing image hosting route without requiring a new production worker.
        'queue_connection' => env('PRODUCT_CONTENT_QUEUE_CONNECTION', env('APP_ENV') === 'production' ? 'deferred' : 'database'),
        'endpoint' => env('OPENAI_RESPONSES_ENDPOINT', 'https://api.openai.com/v1/responses'),
        'model' => env('OPENAI_PRODUCT_CONTENT_MODEL', 'gpt-5.6-sol'),
        'reasoning_effort' => env('OPENAI_PRODUCT_CONTENT_REASONING_EFFORT', 'high'),
        'timeout' => (int) env('OPENAI_PRODUCT_CONTENT_TIMEOUT', 240),
    ],

];
