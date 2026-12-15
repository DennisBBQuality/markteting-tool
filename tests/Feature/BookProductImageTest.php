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
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class BookProductImageTest extends TestCase
{
    use RefreshDatabase;

    public static function selections(): array
    {
        return [
            [[], ['boek_klassiek']],
            [['book_styles' => ['asian', 'mediterranean']], ['boek_mediterraan', 'boek_aziatisch']],
            [['book_styles' => ['classic', 'mediterranean', 'asian']], ['boek_klassiek', 'boek_mediterraan', 'boek_aziatisch']],
        ];
    }

    #[DataProvider('selections')]
    public function test_a_member_gets_one_photo_and_seo_job_per_selected_background(array $selection, array $expected): void
    {
        Queue::fake();
        Storage::fake('local');
        $this->actingAsUser(['rol' => 'lid']);
        $response = $this->post('/api/images/generate', [
            ...$selection, 'product_type' => 'book', 'product_name' => 'Testboek', 'quantity' => 1,
            'foto' => UploadedFile::fake()->image('cover.jpg', 30, 40),
        ], ['Accept' => 'application/json'])->assertAccepted()->assertJsonPath('expected_count', count($expected));
        $request = ProductImageRequest::findOrFail($response->json('request_id'));
        (new GenerateProductImages($request->id))->handle(app(FakeProductImageGenerator::class));
        $result = $this->getJson('/api/images/requests/'.$request->id)->assertOk()
            ->assertJsonPath('context.book_styles', $selection['book_styles'] ?? ['classic'])
            ->assertJsonPath('image_status', 'completed')->json('results');
        $this->assertSame($expected, array_column($result, 'style_id'));
        Queue::assertPushed(GenerateProductImageSeo::class, count($expected));
    }

    public function test_invalid_selections_do_not_start_generation(): void
    {
        Queue::fake();
        Storage::fake('local');
        foreach ([['book_styles' => []], ['book_styles' => ['asian', 'asian']], ['book_styles' => ['bbq']],
            ['variant_groups' => ['raw']], ['product_type' => 'meat', 'book_styles' => ['asian']]] as $invalid) {
            $this->actingAsUser();
            $this->post('/api/images/generate', [
                'product_type' => 'book', 'product_name' => 'Testboek', 'quantity' => 1,
                'foto' => UploadedFile::fake()->image('test.jpg'), ...$invalid,
            ], ['Accept' => 'application/json'])->assertUnprocessable();
        }
        Queue::assertNothingPushed();
    }

    public function test_book_references_match_preview_and_keep_cover_instructions_separate_from_food(): void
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
            $this->assertSame('image/jpeg', getimagesize(public_path("img/boek-{$name}.jpg"))['mime']);
            $prompt = $builder->prompt(ImagePrompt::DEFAULT_PRODUCT_PHOTO_PROMPT, $context, $plans[$index]);
            $this->assertStringContainsString('volledige omslag', $prompt);
            $this->assertStringContainsString('lege achtergrond', $prompt);
            $this->assertStringNotContainsString('vlees', $prompt);
        }
    }
}
