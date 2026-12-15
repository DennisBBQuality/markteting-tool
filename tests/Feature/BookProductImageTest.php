<?php

namespace Tests\Feature;

use App\Jobs\GenerateProductImages;
use App\Jobs\GenerateProductImageSeo;
use App\Models\ImagePrompt;
use App\Models\ProductImageRequest;
use App\Services\FakeProductImageGenerator;
use App\Services\OpenAiProductImageGenerator;
use App\Services\ProductImageFormat;
use App\Services\ProductImagePromptBuilder;
use App\Services\ProductImageSeoAnalyzer;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class BookProductImageTest extends TestCase
{
    use RefreshDatabase;

    public function test_one_book_image_per_request_cycles_independently_for_each_user(): void
    {
        Queue::fake();
        Storage::fake('local');
        $this->actingAsUser(['rol' => 'lid']);
        $submit = function (array $input = []) {
            $this->travel(2)->minutes();

            return $this->post('/api/images/generate', [
                'product_type' => 'book', 'product_name' => 'Testboek', 'quantity' => 1,
                'foto' => UploadedFile::fake()->image('cover.jpg', 30, 40), ...$input,
            ], ['Accept' => 'application/json']);
        };
        $first = $submit(['book_styles' => ['asian', 'mediterranean']])
            ->assertAccepted()->assertJsonPath('context.book_styles', ['classic'])->assertJsonPath('expected_count', 1);
        $submit(['product_type' => 'fish', 'variant_groups' => ['pan']])->assertAccepted()->assertJsonMissingPath('context.book_styles');
        $submit(['variant_groups' => ['raw']])->assertUnprocessable();
        foreach (['mediterranean', 'asian', 'classic'] as $style) {
            $submit()->assertAccepted()->assertJsonPath('expected_count', 1)->assertJsonPath('context.book_styles', [$style]);
        }
        // Processing an earlier job must use its saved reference without advancing the cycle.
        $id = $first->json('request_id');
        (new GenerateProductImages($id))->handle(app(FakeProductImageGenerator::class));
        $this->getJson('/api/images/requests/'.$id)->assertOk()->assertJsonPath('image_status', 'completed')
            ->assertJsonCount(1, 'results')->assertJsonPath('results.0.style_id', 'boek_klassiek');
        Queue::assertPushed(GenerateProductImageSeo::class, 1);
        $submit()->assertAccepted()->assertJsonPath('context.book_styles', ['mediterranean']);
        $this->actingAsUser();
        $submit()->assertAccepted()->assertJsonPath('context.book_styles', ['classic']);
    }

    public function test_historical_sets_retain_all_images_and_rotation_continues_after_last_rendered_style(): void
    {
        Queue::fake();
        Storage::fake('local');
        $user = $this->actingAsUser();
        $context = ['product_type' => 'book', 'book_styles' => ['mediterranean', 'classic']];
        $legacy = ProductImageRequest::create([
            'user_id' => $user->id, 'status' => 'completed', 'source_path' => 'test.png',
            'prompt' => 'Test', 'generation_context' => $context,
        ]);
        $this->post('/api/images/generate', [
            'product_type' => 'book', 'product_name' => 'Testboek',
            'foto' => UploadedFile::fake()->image('cover.jpg', 30, 40),
        ], ['Accept' => 'application/json'])->assertAccepted()->assertJsonPath('context.book_styles', ['asian']);
        $plans = (new ProductImagePromptBuilder)->plans($legacy->fresh()->generation_context);
        $this->assertSame(['boek_klassiek', 'boek_mediterraan'], array_column($plans, 'style_id'));
    }

    public function test_book_references_keep_cover_instructions_separate_from_food(): void
    {
        config(['services.product_images.driver' => 'openai', 'services.product_images.openai.api_key' => 'test-key']);
        Http::preventStrayRequests();
        Http::fake(['*' => Http::response(['data' => [['b64_json' => base64_encode(ProductImageFormat::placeholder())]]])]);
        $context = ['product_type' => 'book', 'product_name' => 'Testboek', 'book_styles' => ['classic', 'mediterranean', 'asian']];
        $builder = new ProductImagePromptBuilder;
        $plans = $builder->plans($context);
        $this->assertStringContainsString('gesigneerde editie', app(ProductImageSeoAnalyzer::class)->instructions($context));
        app(OpenAiProductImageGenerator::class)->generateForProduct(
            [UploadedFile::fake()->image('cover.png', 30, 40)], ImagePrompt::DEFAULT_PRODUCT_PHOTO_PROMPT, $context);
        Http::assertSentCount(3);
        foreach (Http::recorded() as $index => [$request]) {
            $name = ['klassiek', 'mediterraan', 'aziatisch'][$index];
            $files = collect($request->data())->pluck('filename')->filter()->values();
            $this->assertCount(2, $files);
            $this->assertSame("style-boek-{$name}.png", $files->last());
            $prompt = $builder->prompt(ImagePrompt::DEFAULT_PRODUCT_PHOTO_PROMPT, $context, $plans[$index]);
            $this->assertStringContainsString('volledige omslag', $prompt);
            $this->assertStringContainsString('lege achtergrond', $prompt);
            $this->assertStringNotContainsString('vlees', $prompt);
        }
    }
}
