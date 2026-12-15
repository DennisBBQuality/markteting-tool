// ========== Image Converter ==========
let converterState = {
  files: [],
  results: [],
  converting: false,
  seoData: {}, // { index: { beschrijving, bestandsnaam, altTekst, titel, slug } }
};

let productImageState = {
  files: [],
  previewUrls: [],
  mainIndex: 0,
  productType: 'meat',
  variantGroups: ['raw', 'bbq', 'pan'],
  bookStyles: ['classic'],
  context: null,
  results: [],
  generating: false,
  requestId: null,
  completedRequestId: null,
  pollTimer: null,
  pollFailures: 0,
};

const PRODUCT_IMAGE_REQUEST_KEY = 'pitboard-product-image-request';
// Reopen an existing owned photoset without regenerating images or SEO.
function productImageRecoveryId(search = window.location.search) {
  const id = new URLSearchParams(search).get('image_request');
  return /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id || '') ? id : null;
}
const BOOK_STYLES = [
  { id: 'classic', name: 'Klassiek', detail: 'Donkere doek, peper en grof zout' },
  { id: 'mediterranean', name: 'Mediterraan', detail: 'Rozemarijn, citroen en knoflook' },
  { id: 'asian', name: 'Aziatisch', detail: 'Chili, limoen en bosui' },
];

const PRODUCT_IMAGE_VARIANTS = [
  { id: 'raw', name: 'Rauwe variant', count: 2, detail: 'De twee bestaande rauwe settings' },
  { id: 'bbq', name: 'BBQ', count: 2, detail: 'Buiten-BBQ en donkere serveersetting' },
  { id: 'pan', name: 'Pan', count: 1, detail: 'Pan en fornuis · 5 afwisselende keukenstijlen' },
  { id: 'oven', name: 'Oven', count: 1, detail: 'Huishoudelijke oven · 5 afwisselende keukenstijlen' },
  { id: 'airfryer', name: 'Airfryer', count: 1, detail: 'Airfryer · 5 afwisselende keukenstijlen' },
];

// Nederlandse stopwoorden voor bestandsnamen en titels
const NL_STOPWOORDEN = [
  'van', 'op', 'een', 'de', 'het', 'in', 'met', 'voor', 'aan', 'bij',
  'door', 'naar', 'om', 'over', 'uit', 'tot', 'te', 'en', 'of', 'maar',
  'als', 'dan', 'die', 'dat', 'deze', 'dit', 'zijn', 'wordt', 'worden',
  'werd', 'is', 'was', 'heeft', 'hebben', 'kan', 'zal', 'zou', 'mag',
  'moet', 'er', 'hier', 'daar', 'zo', 'nog', 'wel', 'niet', 'ook', 'al'
];

function renderConverter() {
  const container = document.getElementById('view-converter');

  productImageState.previewUrls.forEach(url => URL.revokeObjectURL(url));
  if (productImageState.pollTimer) clearTimeout(productImageState.pollTimer);
  const pendingRequestId = productImageRecoveryId() || sessionStorage.getItem(PRODUCT_IMAGE_REQUEST_KEY);
  productImageState = {
    files: [],
    previewUrls: [],
    mainIndex: 0,
    productType: 'meat',
    variantGroups: ['raw', 'bbq', 'pan'],
    bookStyles: ['classic'],
    context: null,
    results: [],
    generating: Boolean(pendingRequestId),
    requestId: pendingRequestId,
    completedRequestId: null,
    pollTimer: null,
    pollFailures: 0,
  };

  container.innerHTML = `
    <div class="page-header">
      <h2><i class="fas fa-image" style="color:var(--primary)"></i> Afbeeldingen</h2>
      <p style="color:var(--text-light);font-size:14px;">Maak productfoto's en converteer afbeeldingen naar WEBP</p>
    </div>

    <section class="product-image-card" aria-labelledby="product-image-title">
      <div class="product-image-header">
        <div>
          <span class="product-image-eyebrow">AI productfotografie</span>
          <h3 id="product-image-title">Productfoto Generator</h3>
          <p>Maak betrouwbare productfoto's vanuit maximaal vijf echte referentiefoto's. Websiteformaat: liggend 4:3 (1536 × 1152 pixels).</p>
          <p><i class="fas fa-circle-check" style="color:var(--success);"></i> BBQuality-stijlbibliotheek actief: eigen rauwe setting voor vlees en vis, met verschillende bereide sferen.</p>
        </div>
        ${App.currentUser?.rol === 'admin' ? `<button class="btn btn-outline" type="button" onclick="openProductPromptModal()">
          <i class="fas fa-pen"></i> Prompt instellen
        </button>` : ''}
      </div>

      <div class="product-image-form">
        <div class="form-group image-model-picker" id="image-model-picker-generator"></div>
        <div class="product-type-picker" role="radiogroup" aria-label="Soort opdracht">
          <button type="button" class="active" data-type="meat" onclick="setProductImageType('meat')"><i class="fas fa-drumstick-bite"></i><strong>Vlees</strong><span>Kies zelf je varianten</span></button>
          <button type="button" data-type="fish" onclick="setProductImageType('fish')"><i class="fas fa-fish"></i><strong>Vis</strong><span>Kies zelf je varianten</span></button>
          <button type="button" data-type="dough" onclick="setProductImageType('dough')"><i class="fas fa-bread-slice"></i><strong>Deeg</strong><span>3 productfoto's</span></button>
          <button type="button" data-type="accessory" onclick="setProductImageType('accessory')"><i class="fas fa-utensils"></i><strong>Accessoires</strong><span>3 productfoto's</span></button>
          <button type="button" data-type="sauce" onclick="setProductImageType('sauce')"><i class="fas fa-bottle-droplet"></i><strong>Saus of rub</strong><span>2 productfoto's</span></button>
          <button type="button" data-type="bundle" onclick="setProductImageType('bundle')"><i class="fas fa-box-open"></i><strong>Totaalpakket</strong><span>2 totaalbeelden</span></button>
          <button type="button" data-type="book" onclick="setProductImageType('book')"><i class="fas fa-book"></i><strong>Boeken</strong><span>1 tot 3 productfoto’s</span></button>
        </div>
        <fieldset class="product-image-variants hidden" id="product-image-books">
          <legend>Welke achtergrond wil je voor dit boek?</legend>
          <div class="product-image-variant-options">
            ${BOOK_STYLES.map(style => `<label>
              <input type="checkbox" value="${style.id}" ${productImageState.bookStyles.includes(style.id) ? 'checked' : ''} onchange="setBookStyle('${style.id}', this.checked)">
              <span><strong>${style.name}</strong><span>${style.detail}</span></span>
              <img src="/img/boek-${style.name.toLowerCase()}.jpg" alt="" width="360" height="270" loading="lazy">
            </label>`).join('')}
          </div>
          <p>Gebruik een scherpe foto van de volledige voorkant als hoofdfoto. Het boek komt licht gedraaid op het hout te liggen.</p>
          <small>Elke gekozen achtergrond levert één foto op en brengt eigen kosten met zich mee.</small>
        </fieldset>
        <div class="form-group hidden" id="product-image-dough-group">
          <label for="product-image-dough-kind">Welk soort deegproduct?</label>
          <select id="product-image-dough-kind"><option value="bread">Brood</option><option value="pizza_balls">Deegbollen / pizzabollen</option></select>
          <small>Brood krijgt een huiselijke oven. Deegbollen krijgen een pizzaoven op de achtergrond en worden voor de BBQ-foto pizza’s op een pizzasteen in de kamado.</small>
        </div>
        <p class="hidden" id="product-image-three-scenes">Vaste reeks: 1. Zwart boven en houten planken onder · 2. Huiselijke keuken, iets minder licht · 3. BBQ buiten. Controleer productdetails en eventuele opschriften vóór gebruik.</p>
        <fieldset class="product-image-variants" id="product-image-variants">
          <legend>Welke varianten wil je maken?</legend>
          <div class="product-image-variant-options">
            ${PRODUCT_IMAGE_VARIANTS.map(v => `<label><input type="checkbox" value="${v.id}" ${productImageState.variantGroups.includes(v.id) ? 'checked' : ''} onchange="setProductImageVariant('${v.id}', this.checked)"><span><strong>${v.name} <small>${v.count} foto${v.count === 1 ? '' : '’s'}</small></strong><span>${v.detail}</span></span></label>`).join('')}
          </div>
          <p id="product-image-variant-summary" role="status" aria-live="polite">5 foto’s geselecteerd. Meer varianten betekent meer verwerkingstijd en API-kosten.</p>
          <small>Per nieuwe fotoset wisselt de keukenstijl: licht modern, warm modern, landelijk, donker eigentijds en mediterraan huiselijk. Pan, Oven en Airfryer hebben elk 5 stijlen; je ontvangt 1 foto per gekozen apparaat. De apparaten bepalen de setting; controleer zelf of de bereidingswijze geschikt is voor het product.</small>
        </fieldset>
        <div class="product-image-fields">
          <div class="form-group"><label for="product-image-name">Productnaam *</label><input id="product-image-name" type="text" maxlength="160" placeholder="Bijvoorbeeld Black Angus picanha" oninput="updateProductImageForm()"></div>
          <div class="form-group"><label for="product-image-quantity">Exact aantal *</label><input id="product-image-quantity" type="number" min="1" max="100" value="1" oninput="updateProductImageForm()"><small>Dit aantal wordt in iedere foto aangehouden.</small></div>
        </div>
        <div class="form-group">
          <label for="product-image-notes">Producttekst en belangrijke productdetails <span>(optioneel)</span></label>
          <textarea id="product-image-notes" rows="8" aria-describedby="product-image-notes-help" placeholder="Plak hier de volledige producttekst. Ook korte, feitelijke productdetails zijn welkom."></textarea>
          <small id="product-image-notes-help">Je producttekst is de belangrijkste bron voor de SEO. De alt-tekst beschrijft het relevante product op de foto, niet alle aankleding. Laat je dit leeg of vul je alleen een productnaam in, dan maken we de SEO vanuit de productnaam en de foto. Geen ingestelde tekenlimiet; tekst wordt niet stilzwijgend afgekapt.</small>
        </div>
        <div class="form-group hidden" id="product-image-components-group"><label for="product-image-components">Onderdelen zonder eigen foto <span>(indien van toepassing)</span></label><textarea id="product-image-components" rows="3" maxlength="3000" placeholder="Beschrijf ieder ontbrekend onderdeel en het exacte aantal"></textarea></div>
      </div>

      <div class="product-image-workspace" onpaste="handleProductImagePaste(event)">
        <div class="product-image-upload">
        <div class="product-image-dropzone" id="product-image-dropzone"
          role="button" tabindex="0"
          onclick="document.getElementById('product-image-file-input').click()"
          onkeydown="handleProductImageDropzoneKeydown(event)">
          <i class="fas fa-camera"></i>
          <h4>Upload 1 tot 5 referentiefoto's</h4>
          <p>Sleep foto's hierheen of klik om te kiezen</p>
          <span>JPG, PNG of WEBP · maximaal 25 MB per foto</span>
        </div>
        <input type="file" id="product-image-file-input" multiple accept="image/jpeg,image/png,image/webp"
          style="display:none" onchange="handleProductImageFiles(this.files)">
        <button class="btn btn-outline" id="product-image-paste-btn" type="button" onclick="pasteProductImageFromClipboard()" aria-describedby="product-image-paste-help">
          <i class="fas fa-paste" aria-hidden="true"></i> Afbeelding plakken
        </button>
        <p class="product-image-paste-help" id="product-image-paste-help">Kopieer een afbeelding en klik op plakken. Of selecteer het fotovak met Tab en gebruik Cmd+V / Ctrl+V.</p>
        <p class="product-image-paste-help" id="product-image-paste-status" role="status" aria-live="polite"></p>
        </div>
        <div class="product-image-selection" id="product-image-selection">
          <div class="product-image-empty-preview">
            <i class="fas fa-drumstick-bite"></i>
            <span>Je referentiefoto's verschijnen hier</span>
          </div>
        </div>
      </div>

      <div class="product-image-actions">
        <button class="btn btn-primary btn-lg" id="product-image-generate-btn" type="button"
          onclick="startProductImageGeneration()" disabled>
          <i class="fas fa-wand-magic-sparkles"></i> Maak productfoto
        </button>
        <span class="product-image-action-hint" id="product-image-action-hint">Alleen de gekozen varianten worden gemaakt, met eigen SEO per foto. Je mag ondertussen verder werken.</span>
        <button class="btn btn-outline hidden" id="product-image-stop-btn" type="button" onclick="stopProductImageGeneration()"><i class="fas fa-stop" aria-hidden="true"></i> Stoppen</button>
      </div>

      <div class="product-image-status hidden" id="product-image-status" role="status" aria-live="polite"></div>
      <div class="product-image-results hidden" id="product-image-results" aria-live="polite"></div>
    </section>

    <section class="webp-converter-section" aria-labelledby="webp-converter-title">
      <div class="section-heading">
        <span class="product-image-eyebrow">Optimaliseren</span>
        <h3 id="webp-converter-title">Converter naar WEBP</h3>
        <p>Converteer afbeeldingen naar WEBP en genereer SEO-optimale metadata.</p>
      </div>

      <div class="converter-layout">
      <!-- Upload zone -->
      <div class="converter-upload-card">
        <div class="converter-dropzone" id="converter-dropzone"
          onclick="document.getElementById('converter-file-input').click()">
          <i class="fas fa-cloud-upload-alt"></i>
          <h3>Sleep bestanden hierheen</h3>
          <p>of klik om bestanden te selecteren</p>
          <span class="converter-formats">JPG, JPEG, PNG, GIF, BMP, TIFF, PDF</span>
        </div>
        <input type="file" id="converter-file-input" multiple
          accept=".jpg,.jpeg,.png,.gif,.bmp,.tiff,.tif,.pdf"
          style="display:none"
          onchange="handleConverterFiles(this.files)">

        <div class="converter-settings">
          <div class="converter-quality">
            <label>Kwaliteit: <strong id="quality-value">80</strong>%</label>
            <input type="range" id="converter-quality" min="1" max="100" value="80"
              oninput="document.getElementById('quality-value').textContent = this.value">
          </div>
          <div class="converter-quality-hints">
            <span>Klein bestand</span>
            <span>Hoge kwaliteit</span>
          </div>
        </div>
      </div>

      <!-- File list -->
      <div id="converter-file-list" class="converter-file-list"></div>

      <!-- Convert button -->
      <div id="converter-actions" class="converter-actions" style="display:none;">
        <button class="btn btn-primary btn-lg" id="convert-btn" onclick="startConversion()">
          <i class="fas fa-sync-alt"></i> Converteer naar WEBP
        </button>
        <button class="btn btn-outline" onclick="clearConverter()">
          <i class="fas fa-trash"></i> Wis alles
        </button>
      </div>

      <!-- Results -->
      <div id="converter-results" class="converter-results" style="display:none;">
        <div class="converter-results-header">
          <h3><i class="fas fa-check-circle" style="color:var(--success)"></i> Conversie voltooid</h3>
          <button class="btn btn-primary btn-sm" onclick="downloadAllWebp()">
            <i class="fas fa-download"></i> Download alles
          </button>
        </div>
        <div id="converter-results-list" class="converter-results-list"></div>
        <div id="converter-stats" class="converter-stats"></div>
      </div>
      </div>
    </section>
  `;

  converterState = { files: [], results: [], converting: false, seoData: {} };
  initProductImageDropzone();
  initDropzone();
  ImageModelPicker.load('generator');
  if (pendingRequestId) {
    showProductImagePendingState();
    pollProductImageRequest(pendingRequestId);
  }
}

function initProductImageDropzone() {
  const dropzone = document.getElementById('product-image-dropzone');
  if (!dropzone) return;

  dropzone.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropzone.classList.add('dragover');
  });

  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    dropzone.classList.remove('dragover');
    handleProductImageFiles(event.dataTransfer.files);
  });
}

function handleProductImageDropzoneKeydown(event) {
  if (!['Enter', ' '].includes(event.key)) return;

  event.preventDefault();
  document.getElementById('product-image-file-input')?.click();
}

function productImagePasteMessage(message) {
  const status = document.getElementById('product-image-paste-status');
  if (status) status.textContent = message;
}

function productImageClipboardFile(blob) {
  const extension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[blob.type] || 'afbeelding';
  productImageState.pasteSequence = (productImageState.pasteSequence || 0) + 1;
  return new File([blob], `geplakte-afbeelding-${Date.now()}-${productImageState.pasteSequence}.${extension}`, { type: blob.type });
}

function addProductImageClipboardFiles(files) {
  if (!files.length) {
    productImagePasteMessage('Geen afbeelding gevonden. Kies bij het kopiëren voor “Afbeelding kopiëren”, niet voor de link. Je kunt ook een JPG, PNG of WEBP uploaden.');
    return;
  }
  const { added, errors } = handleProductImageFiles(files);
  productImagePasteMessage([
    added ? `${added === 1 ? 'Afbeelding toegevoegd' : `${added} afbeeldingen toegevoegd`} aan je referentiefoto’s.` : '',
    ...errors,
  ].filter(Boolean).join(' '));
}

async function pasteProductImageFromClipboard() {
  const state = productImageState;
  const button = document.getElementById('product-image-paste-btn');
  if (!button || state.pasting) return;
  if (state.generating || state.files.length >= 5) {
    productImagePasteMessage(state.generating ? 'Wacht tot de huidige fotoset klaar is.' : 'Je kunt maximaal vijf referentiefoto’s gebruiken. Verwijder eerst een foto.');
    return;
  }
  const fallback = 'Het fotovak is geselecteerd: druk op Cmd+V (Mac) of Ctrl+V (Windows), of upload de afbeelding.';
  if (!navigator.clipboard?.read) {
    document.getElementById('product-image-dropzone')?.focus();
    productImagePasteMessage(`Deze browser ondersteunt de plakknop niet. ${fallback}`);
    return;
  }
  state.pasting = true;
  button.disabled = true;
  updateProductImageForm();
  productImagePasteMessage('Afbeelding ophalen… Geef toestemming als je browser daarom vraagt.');
  const current = () => productImageState === state && button.isConnected
    && document.getElementById('product-image-paste-btn') === button;
  try {
    // Read only after this explicit click, and never request text, HTML or remote URLs.
    const items = await navigator.clipboard.read();
    const files = [];
    for (const item of items) {
      if (!current()) return;
      const type = ['image/png', 'image/jpeg', 'image/webp'].find(type => item.types.includes(type));
      if (type) {
        const blob = await item.getType(type);
        if (!current()) return;
        files.push(productImageClipboardFile(blob));
      }
    }
    if (current()) addProductImageClipboardFiles(files);
  } catch (error) {
    if (current()) {
      document.getElementById('product-image-dropzone')?.focus();
      productImagePasteMessage(`De browser kon het klembord niet lezen of gaf geen toestemming. ${fallback}`);
    }
  } finally {
    state.pasting = false;
    if (current()) {
      button.disabled = false;
      updateProductImageForm();
    }
  }
}

function handleProductImagePaste(event) {
  // Only the reference-photo area handles paste; text fields keep their normal behaviour.
  if (event.target?.closest('input, textarea, [contenteditable="true"]')) return;
  const files = Array.from(event.clipboardData?.files || []).filter(file => file.type.startsWith('image/'));
  if (!files.length) return;
  event.preventDefault();
  if (productImageState.pasting) return;
  addProductImageClipboardFiles(files.map(productImageClipboardFile));
}

function handleProductImageFiles(fileList) {
  const result = { added: 0, errors: [] };
  const reject = message => { result.errors.push(message); toast(message, 'error'); };
  if (productImageState.generating) {
    reject('Wacht tot de huidige fotoset klaar is.');
    return result;
  }
  // FileList is live in browsers: copy it before resetting the input.
  const selectedFiles = Array.from(fileList || []);
  const input = document.getElementById('product-image-file-input');
  if (input) input.value = '';
  if (selectedFiles.length === 0) return result;

  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  for (const file of selectedFiles) {
    if (productImageState.files.length >= 5) {
      reject('Je kunt maximaal vijf referentiefoto\'s gebruiken.');
      break;
    }
    if (!allowedTypes.includes(file.type)) {
      reject(`${file.name} is geen JPG-, PNG- of WEBP-afbeelding.`);
      continue;
    }
    if (file.size === 0 || file.size > 25 * 1024 * 1024) {
      reject(`${file.name} ${file.size === 0 ? 'is leeg' : 'is groter dan 25 MB'}.`);
      continue;
    }
    if (productImageState.files.some(existing => existing.name === file.name && existing.size === file.size)) continue;
    productImageState.files.push(file);
    productImageState.previewUrls.push(URL.createObjectURL(file));
    result.added++;
  }

  if (!result.added) return result;
  productImageState.results = [];

  document.getElementById('product-image-results')?.classList.add('hidden');
  renderProductImageSelection();
  return result;
}

function renderProductImageSelection() {
  const selection = document.getElementById('product-image-selection');
  const button = document.getElementById('product-image-generate-btn');
  if (!selection || !button) return;

  if (!productImageState.files.length) {
    selection.innerHTML = `
      <div class="product-image-empty-preview">
        <i class="fas fa-drumstick-bite"></i>
        <span>Je referentiefoto's verschijnen hier</span>
      </div>`;
    button.disabled = true;
    return;
  }

  selection.innerHTML = `<div class="product-reference-grid">${productImageState.files.map((file, index) => `
    <article class="product-reference-card ${index === productImageState.mainIndex ? 'is-main' : ''}">
      <img src="${productImageState.previewUrls[index]}" alt="Referentie ${index + 1}">
      <div><strong>${escHtml(file.name)}</strong><small>${formatFileSize(file.size)}</small></div>
      <button type="button" class="reference-main" onclick="setProductImageMain(${index})" ${index === productImageState.mainIndex ? 'disabled' : ''}>${index === productImageState.mainIndex ? '<i class="fas fa-star"></i> Hoofdfoto' : 'Maak hoofdfoto'}</button>
      <button class="btn-icon" type="button" onclick="removeProductImageFile(${index})" title="Foto verwijderen"><i class="fas fa-times"></i></button>
    </article>`).join('')}</div>`;
  updateProductImageForm();
}

function removeProductImageFile(index) {
  if (productImageState.generating) return;
  URL.revokeObjectURL(productImageState.previewUrls[index]);
  productImageState.files.splice(index, 1);
  productImageState.previewUrls.splice(index, 1);
  productImageState.mainIndex = Math.min(productImageState.mainIndex, Math.max(0, productImageState.files.length - 1));
  productImageState.results = [];
  document.getElementById('product-image-results')?.classList.add('hidden');
  renderProductImageSelection();
}

function setProductImageMain(index) {
  if (productImageState.generating) return;
  productImageState.mainIndex = index;
  renderProductImageSelection();
}

function setProductImageType(type) {
  if (productImageState.generating) return;
  productImageState.productType = type;
  document.querySelectorAll('.product-type-picker button').forEach(button => button.classList.toggle('active', button.dataset.type === type));
  document.getElementById('product-image-components-group')?.classList.toggle('hidden', type !== 'bundle');
  updateProductImageForm();
}

function selectedProductImageCount() {
  if (productImageState.productType === 'book') return productImageState.bookStyles.length;
  if (['dough', 'accessory'].includes(productImageState.productType)) return 3;
  if (!['meat', 'fish'].includes(productImageState.productType)) return 2;
  return PRODUCT_IMAGE_VARIANTS.reduce((total, variant) => total + (productImageState.variantGroups.includes(variant.id) ? variant.count : 0), 0);
}

function setBookStyle(id, checked) {
  if (productImageState.generating || productImageState.productType !== 'book') return;
  productImageState.bookStyles = BOOK_STYLES.map(style => style.id)
    .filter(key => key === id ? checked : productImageState.bookStyles.includes(key));
  updateProductImageForm();
}

function setProductImageVariant(id, checked) {
  if (productImageState.generating || !PRODUCT_IMAGE_VARIANTS.some(v => v.id === id)) return;
  const selected = new Set(productImageState.variantGroups);
  if (checked) selected.add(id); else selected.delete(id);
  productImageState.variantGroups = PRODUCT_IMAGE_VARIANTS.filter(v => selected.has(v.id)).map(v => v.id);
  updateProductImageForm();
}

function updateProductImageForm() {
  const button = document.getElementById('product-image-generate-btn');
  const name = document.getElementById('product-image-name')?.value.trim();
  const quantity = Number(document.getElementById('product-image-quantity')?.value);
  const count = selectedProductImageCount();
  const variants = document.getElementById('product-image-variants');
  document.getElementById('product-image-components-group')?.classList.toggle('hidden', productImageState.productType !== 'bundle');
  document.getElementById('product-image-dough-group')?.classList.toggle('hidden', productImageState.productType !== 'dough');
  document.getElementById('product-image-three-scenes')?.classList.toggle('hidden', !['dough', 'accessory'].includes(productImageState.productType));
  const books = document.getElementById('product-image-books');
  if (books) {
    books.classList.toggle('hidden', productImageState.productType !== 'book');
    books.disabled = productImageState.generating || productImageState.productType !== 'book';
    document.querySelectorAll('#product-image-books input').forEach(input => { input.checked = productImageState.bookStyles.includes(input.value); });
  }
  const doughKind = document.getElementById('product-image-dough-kind');
  if (doughKind) doughKind.disabled = productImageState.generating;
  const nameInput = document.getElementById('product-image-name');
  if (nameInput) nameInput.placeholder = ({ book: 'Boektitel en eventueel de auteur', dough: 'Bijvoorbeeld pizzabollen of stokbrood', accessory: 'Bijvoorbeeld BBQ-tang of pizzasteen' })[productImageState.productType] || 'Bijvoorbeeld Black Angus picanha';
  if (variants) {
    variants.classList.toggle('hidden', !['meat', 'fish'].includes(productImageState.productType));
    variants.disabled = productImageState.generating;
  }
  document.querySelectorAll('#product-image-variants input').forEach(input => { input.checked = productImageState.variantGroups.includes(input.value); });
  const summary = document.getElementById('product-image-variant-summary');
  if (summary) summary.textContent = count ? `${count} foto${count === 1 ? '' : '’s'} geselecteerd. Meer varianten betekent meer verwerkingstijd en API-kosten.` : 'Kies minimaal één variant om foto’s te maken.';
  if (button) button.disabled = productImageState.generating || Boolean(productImageState.pasting) || !productImageState.files.length || !name || quantity < 1
    || !count || !ImageModelPicker.selection('generator');
  if (button && !productImageState.generating) button.innerHTML = count
    ? `<i class="fas fa-wand-magic-sparkles"></i> Maak ${count} ${productImageState.productType === 'bundle' ? 'totaalbeelden' : count === 1 ? 'productfoto' : 'productfoto\'s'}`
    : 'Kies minimaal één variant';
}

async function openProductPromptModal() {
  if (App.currentUser?.rol !== 'admin') return;
  const owner = App.currentUser.id;
  let data;

  try {
    data = await api('/api/images/prompt');
  } catch (error) {
    toast('De productfotoprompt kon niet worden geladen.', 'error');
    return;
  }

  if (!data || App.currentUser?.id !== owner || App.currentUser?.rol !== 'admin') return;

  const modeNotice = data.voorbeeldmodus
    ? `<div class="product-image-mode-notice"><i class="fas fa-flask"></i> Lokale voorbeeldmodus is actief; er worden geen externe API-kosten gemaakt.</div>`
    : '';

  openModal('Prompt instellen', `
    ${modeNotice}
    <div class="form-group">
      <label for="product-image-prompt">Basisinstructie voor de productfoto's</label>
      <textarea id="product-image-prompt" rows="12" maxlength="6000" required>${escHtml(data.prompt)}</textarea>
      <small class="product-image-prompt-help">Regels voor soort product, exact aantal, stijlen en varianten worden automatisch toegevoegd.</small>
    </div>
  `, `
    <button class="btn btn-outline" type="button" onclick="closeModal()">Annuleren</button>
    <button class="btn btn-primary" id="save-product-image-prompt" type="button" onclick="saveProductImagePrompt()">
      <i class="fas fa-save"></i> Prompt opslaan
    </button>
  `);
}

async function saveProductImagePrompt() {
  if (App.currentUser?.rol !== 'admin') return;
  const textarea = document.getElementById('product-image-prompt');
  const button = document.getElementById('save-product-image-prompt');
  const prompt = textarea?.value.trim() || '';

  if (prompt.length < 20) {
    toast('De prompt moet minimaal 20 tekens bevatten.', 'error');
    textarea?.focus();
    return;
  }

  button.disabled = true;
  let result;

  try {
    result = await api('/api/images/prompt', { method: 'PUT', body: { prompt } });
  } catch (error) {
    toast('De productfotoprompt kon niet worden opgeslagen.', 'error');
    return;
  } finally {
    button.disabled = false;
  }

  if (!result) return;
  closeModal();
  toast('De productfotoprompt is opgeslagen.', 'success');
}

async function startProductImageGeneration() {
  if (!productImageState.files.length || productImageState.generating) return;
  if (!selectedProductImageCount()) {
    updateProductImageForm();
    return;
  }

  const productName = document.getElementById('product-image-name')?.value.trim() || '';
  const quantity = Number(document.getElementById('product-image-quantity')?.value || 0);
  if (!productName || quantity < 1) {
    toast('Vul de productnaam en het exacte aantal in.', 'error');
    return;
  }

  const modelSelection = ImageModelPicker.selection('generator');
  if (!modelSelection) {
    showProductImageError('Kies eerst een beschikbaar afbeeldingsmodel. Bevestig bij een nieuw model dat je het wilt testen.');
    return;
  }

  productImageState.generating = true;
  updateProductImageForm();
  const button = document.getElementById('product-image-generate-btn');
  const status = document.getElementById('product-image-status');
  const results = document.getElementById('product-image-results');
  button.disabled = true;
  button.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Productfoto\'s maken...';
  status.classList.remove('hidden');
  status.innerHTML = '<i class="fas fa-wand-magic-sparkles"></i><div><strong>Beeldgeneratie wordt klaargezet</strong><span>Je referenties en aantallen worden gecontroleerd.</span></div>';
  results.classList.add('hidden');

  const formData = new FormData();
  formData.append('image_model', modelSelection.image_model);
  formData.append('accept_experimental', modelSelection.accept_experimental ? '1' : '0');
  productImageState.files.forEach(file => formData.append('fotos[]', file));
  formData.append('main_index', String(productImageState.mainIndex));
  formData.append('product_type', productImageState.productType);
  if (productImageState.productType === 'dough') {
    formData.append('dough_kind', document.getElementById('product-image-dough-kind')?.value || 'bread');
  }
  if (productImageState.productType === 'book') {
    productImageState.bookStyles.forEach(style => formData.append('book_styles[]', style));
  }
  formData.append('product_name', productName);
  formData.append('quantity', String(quantity));
  if (['meat', 'fish'].includes(productImageState.productType)) {
    productImageState.variantGroups.forEach(group => formData.append('variant_groups[]', group));
  }
  formData.append('notes', document.getElementById('product-image-notes')?.value.trim() || '');
  formData.append('components', document.getElementById('product-image-components')?.value.trim() || '');
  const headers = { Accept: 'application/json' };
  const xsrfToken = typeof getCookie === 'function' ? getCookie('XSRF-TOKEN') : null;
  if (xsrfToken) headers['X-XSRF-TOKEN'] = xsrfToken;

  try {
    if (!getCookie('XSRF-TOKEN')) await refreshCsrfCookie();
    const freshToken = getCookie('XSRF-TOKEN');
    if (freshToken) headers['X-XSRF-TOKEN'] = freshToken;
    const response = await fetch('/api/images/generate', { method: 'POST', headers, body: formData });
    if (response.status === 401) {
      showLogin();
      return;
    }

    if (response.status === 429) {
      // A rejected start is not a failed background job. Never automatically
      // retry this paid POST; preserve the user's references and previous set.
      const seconds = Number(response.headers.get('Retry-After'));
      const wait = Number.isFinite(seconds) && seconds > 0
        ? `Probeer het over ${Math.ceil(seconds)} seconden opnieuw.`
        : 'Wacht even en probeer het opnieuw.';
      const message = `De fotogenerator is tijdelijk begrensd. ${wait} Deze poging heeft geen nieuwe foto-opdracht gestart. Je invoer en bestaande foto's zijn bewaard.`;
      showProductImageError(message);
      toast(message, 'error');
      return;
    }

    if (response.status === 413) {
      const message = 'De aanvraag is groter dan de server kan verwerken. Je invoer en referenties blijven staan; er wordt niets stilzwijgend ingekort. Gebruik kleinere foto’s of een kortere producttekst en probeer opnieuw.';
      showProductImageError(message);
      toast(message, 'error');
      return;
    }

    const data = await response.json();
    if (!response.ok) {
      const validationError = data.errors ? Object.values(data.errors).flat()[0] : null;
      const message = data.error || validationError || data.message || 'Productfoto maken is mislukt.';
      showProductImageError(message);
      toast(message, 'error');
      return;
    }

    if (!data.request_id || data.status !== 'queued') {
      showProductImageError('De achtergrondtaak kon niet worden gestart.');
      return;
    }

    productImageState.requestId = data.request_id;
    productImageState.stopRequested = false;
    sessionStorage.setItem(PRODUCT_IMAGE_REQUEST_KEY, data.request_id);
    showProductImagePendingState(data);
    pollProductImageRequest(data.request_id);
  } catch (error) {
    toast('De achtergrondtaak kon niet worden gestart.', 'error');
    showProductImageError('De achtergrondtaak kon niet worden gestart. Je keuzes en referenties zijn bewaard.');
  } finally {
    if (!productImageState.requestId) {
      productImageState.generating = false;
      updateProductImageForm();
      if (productImageState.results.length) results.classList.remove('hidden');
    }
  }
}

function showProductImagePendingState(data = null) {
  const button = document.getElementById('product-image-generate-btn');
  const status = document.getElementById('product-image-status');
  if (!button || !status) return;

  productImageState.generating = true;
  updateProductImageStop(data);
  updateProductImageForm();
  button.disabled = true;
  button.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Productfoto\'s worden gemaakt...';
  renderProductImageProgress(data || {
    status: 'queued',
    progress: 5,
    progress_step: 'queued',
    progress_label: 'Opdracht ontvangen',
    elapsed_seconds: 0,
  });
}

function updateProductImageStop(data = null) {
  const button = document.getElementById('product-image-stop-btn');
  if (!button) return;
  const waiting = data?.status === 'cancelling' || productImageState.stopRequested;
  const visible = !!productImageState.requestId && (data?.can_cancel !== false || waiting);
  button.classList.toggle('hidden', !visible);
  button.disabled = waiting || !!productImageState.stopping;
  button.textContent = waiting ? 'Stop aangevraagd' : productImageState.stopping ? 'Stop aanvragen…' : 'Stoppen';
}

async function stopProductImageGeneration() {
  const requestId = productImageState.requestId;
  if (!requestId || productImageState.stopping || productImageState.stopRequested) return;
  if (!confirm('Deze opdracht stoppen? Beschikbare foto’s en SEO blijven bewaard. Al verzonden AI-aanvragen kunnen nog worden verwerkt en kosten geven. Er starten geen volgende fotogroepen of automatische SEO-taken.')) return;
  productImageState.stopping = true;
  productImageState.pollEpoch = (productImageState.pollEpoch || 0) + 1;
  if (productImageState.pollTimer) clearTimeout(productImageState.pollTimer);
  updateProductImageStop();
  const data = await api(`/api/images/requests/${encodeURIComponent(requestId)}/cancel`, { method: 'POST', body: {},
    silentError: true, onError: message => toast(`Stoppen is niet bevestigd: ${message}`, 'error') });
  if (productImageState.requestId !== requestId) return;
  productImageState.stopping = false;
  if (data && ['cancelled', 'cancelling'].includes(data.status)) productImageState.stopRequested = true;
  updateProductImageStop(data);
  // Read authoritative state again; never claim a stop after a failed POST.
  pollProductImageRequest(requestId);
}

function renderProductImageProgress(data) {
  const status = document.getElementById('product-image-status');
  if (!status) return;
  if (data.status === 'cancelling') {
    status.classList.remove('hidden', 'is-error');
    status.innerHTML = '<div role="status" aria-live="polite"><strong>Stop aangevraagd</strong><span>Er starten geen volgende fotogroepen of automatische SEO-taken. We wachten nog op de al verzonden foto-aanvragen; dit kan enkele minuten duren. Teruggekomen foto’s blijven bewaard. Een verzonden aanvraag kan nog kosten geven.</span></div>';
    return;
  }

  const steps = [
    { key: 'queued', label: 'Foto ontvangen' },
    { key: 'preparing', label: 'Foto voorbereiden' },
    { key: 'generating_product', label: 'Varianten maken' },
    { key: 'saving', label: 'Controleren en opslaan' },
    { key: 'processing_seo', label: 'SEO per foto afronden' },
  ];
  const aliases = { starting: 'queued', generating_prepared: 'generating_product', generating_raw: 'generating_product' };
  const activeKey = aliases[data.progress_step] || data.progress_step || 'queued';
  const activeIndex = Math.max(0, steps.findIndex(step => step.key === activeKey));
  const progress = Math.max(0, Math.min(100, Number(data.progress) || 0));
  const elapsed = formatProductImageElapsed(Number(data.elapsed_seconds) || 0);

  status.classList.remove('hidden', 'is-error');
  status.innerHTML = `
    <div class="product-image-progress-content">
      <div class="product-image-progress-heading">
        <div>
          <strong>${escHtml(data.progress_label || 'OpenAI werkt aan je productfoto\'s')}</strong>
          <span>Verstreken tijd: ${elapsed}. Je mag ondertussen verder werken.</span>
        </div>
        <b>${progress}%</b>
      </div>
      <div class="product-image-progress-track" aria-label="${progress}% voltooid">
        <span style="width:${progress}%"></span>
      </div>
      <ol class="product-image-progress-steps">
        ${steps.map((step, index) => {
          const state = index < activeIndex ? 'done' : index === activeIndex ? 'active' : '';
          const icon = index < activeIndex ? 'fa-check' : index === activeIndex ? 'fa-spinner fa-spin' : 'fa-circle';
          return `<li class="${state}"><i class="fas ${icon}"></i><span>${step.label}</span></li>`;
        }).join('')}
      </ol>
    </div>`;
}

function formatProductImageElapsed(seconds) {
  if (seconds < 60) return `${Math.max(0, Math.floor(seconds))} seconden`;

  const minutes = Math.floor(seconds / 60);
  const remainder = Math.floor(seconds % 60);
  return `${minutes} min ${remainder} sec`;
}

function showProductImageError(message) {
  const status = document.getElementById('product-image-status');
  if (!status) return;

  status.classList.remove('hidden');
  status.classList.add('is-error');
  status.innerHTML = `
    <i class="fas fa-triangle-exclamation"></i>
    <div>
      <strong>De opdracht is niet afgerond</strong>
      <span>${escHtml(message)}</span>
    </div>`;
}

async function pollProductImageRequest(requestId) {
  if (!requestId || productImageState.requestId !== requestId) return;
  const epoch = productImageState.pollEpoch || 0;

  try {
    const response = await fetch(`/api/images/requests/${encodeURIComponent(requestId)}`, {
      headers: { Accept: 'application/json' },
    });
    if (response.status === 401) {
      showLogin();
      return;
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Status ophalen is mislukt.');
    if (productImageState.requestId !== requestId || epoch !== (productImageState.pollEpoch || 0)) return;
    productImageState.pollFailures = 0;
    updateProductImageStop(data);
    if (!productImageState.context && data.context) {
      productImageState.context = data.context;
      productImageState.productType = data.context.product_type || productImageState.productType;
      const doughKind = document.getElementById('product-image-dough-kind');
      if (doughKind && data.context.dough_kind) doughKind.value = data.context.dough_kind;
      if (Array.isArray(data.context.book_styles)) productImageState.bookStyles = [...data.context.book_styles];
      if (Array.isArray(data.context.variant_groups)) productImageState.variantGroups = [...data.context.variant_groups];
      document.querySelectorAll('.product-type-picker button').forEach(button => button.classList.toggle('active', button.dataset.type === productImageState.productType));
      updateProductImageForm();
    }

    if (Array.isArray(data.results) && data.results.length) {
      productImageState.results = data.results;
      productImageState.context = data.context || productImageState.context;
      productImageState.completedRequestId = requestId;
      renderProductImageResults();
    }
    if (data.status === 'cancelled') {
      finishProductImageRequest(false, !!productImageState.results.length);
      const status = document.getElementById('product-image-status');
      status?.classList.remove('hidden', 'is-error');
      if (status) status.innerHTML = '<div role="status"><strong>Opdracht handmatig gestopt</strong><span>Beschikbare foto’s en SEO zijn bewaard. Al verzonden AI-aanvragen kunnen nog kosten geven. Je kunt een nieuwe opdracht starten of ontbrekende SEO apart maken.</span></div>';
      return;
    }
    if (data.status === 'completed' && productImagesSeoReady(data.results)) {
      const expected = Number(data.expected_count ?? data.context?.photo_count ?? (['dough', 'accessory'].includes(data.context?.product_type) ? 3 : ['meat', 'fish'].includes(data.context?.product_type ?? 'meat') ? 4 : 2));
      if (!Array.isArray(data.results) || data.results.length !== expected) {
        throw new Error(`De beeldservice leverde niet de verwachte ${expected} productfoto's op.`);
      }
      productImageState.results = data.results;
      productImageState.context = data.context || null;
      productImageState.completedRequestId = requestId;
      finishProductImageRequest();
      renderProductImageResults();
      toast(expected === 1 ? 'Je productfoto en alle SEO-velden zijn klaar!' : `${expected} productfoto's en alle SEO-velden zijn klaar!`, 'success');
      return;
    }
    if (data.status === 'seo_failed' || (data.status === 'completed' && !productImagesSeoReady(data.results))) {
      finishProductImageRequest(false, true);
      showProductImageError('De foto’s zijn bewaard, maar de SEO is nog niet compleet. Open SEO-gegevens bij de gemarkeerde foto’s. Maak alleen de SEO opnieuw; de foto’s hoeven niet opnieuw gemaakt te worden.');
      return;
    }
    if (data.status === 'failed') {
      const message = data.error || 'Productfoto maken is mislukt. Probeer de opdracht opnieuw.';
      finishProductImageRequest(false, !!productImageState.results.length);
      showProductImageError(message);
      toast(message, 'error');
      return;
    }

    renderProductImageProgress(data);
    productImageState.pollTimer = setTimeout(() => pollProductImageRequest(requestId), 2500);
  } catch (error) {
    if (productImageState.requestId !== requestId || epoch !== (productImageState.pollEpoch || 0)) return;
    productImageState.pollFailures += 1;
    if (productImageState.pollFailures <= 3) {
      productImageState.pollTimer = setTimeout(() => pollProductImageRequest(requestId), 5000);
      return;
    }

    const message = error.message || 'De voortgang kon niet worden geladen. Probeer de opdracht opnieuw.';
    finishProductImageRequest(false, true);
    showProductImageError(message);
    toast(message, 'error');
  }
}

function finishProductImageRequest(hideStatus = true, keepRecovery = false) {
  if (productImageState.pollTimer) clearTimeout(productImageState.pollTimer);
  productImageState.pollTimer = null;
  productImageState.generating = false;
  productImageState.requestId = null;
  productImageState.stopRequested = false;
  updateProductImageStop({can_cancel: false});
  if (!keepRecovery) sessionStorage.removeItem(PRODUCT_IMAGE_REQUEST_KEY);

  const button = document.getElementById('product-image-generate-btn');
  const status = document.getElementById('product-image-status');
  if (button) {
    updateProductImageForm();
  }
  if (hideStatus) status?.classList.add('hidden');
}

function productImagesSeoReady(results = productImageState.results) {
  return Array.isArray(results) && results.length > 0 && results.every(result => result.seo?.ready === true &&
    ['filename', 'alt', 'title', 'caption', 'description'].every(key => typeof result.metadata?.[key] === 'string' &&
      (result.metadata[key].trim() !== '' || (key === 'caption' && result.seo?.optional_fields?.includes('caption')))));
}

function renderProductImageResults() {
  const container = document.getElementById('product-image-results');
  if (!container) return;
  // SEO polling must not reset a user's label check or unfinished refinement input.
  const drafts = new Map();
  document.querySelectorAll('.product-image-result-card[data-asset]').forEach(card => {
    const id = card.dataset.asset;
    drafts.set(`${id}:${card.dataset.version}`, {
      approved: document.getElementById(`product-label-approved-${id}`)?.checked,
      text: document.getElementById(`product-refinement-text-${id}`)?.value || '',
      open: !document.getElementById(`product-refinement-${id}`)?.classList.contains('hidden'),
    });
  });

  container.innerHTML = `
    <div class="product-image-results-header">
      <div>
        <span class="product-image-eyebrow">Resultaat</span>
        <h3>Kies je favoriete productfoto</h3>
        ${productImageState.context?.product_type === 'book' ? '<p><strong>Vergelijk de omslag met het origineel.</strong> Controleer vooral de titel, auteursnaam, kleine letters en illustraties. AI kan details veranderen.</p>' : ''}
        <p>WEBP voor de website: kwaliteitsstand 85, met behoud van de afmetingen. Het originele PNG blijft beschikbaar voor bewerking. Controleer fijne details en etiketten vóór publicatie.</p>
        ${productImageState.context?.image_model ? `<p>Gemaakt met ${escHtml(productImageState.context.image_model)}</p>` : ''}
      </div>
      <span class="product-image-count"><i class="fas ${productImagesSeoReady() ? 'fa-check-circle' : 'fa-clock'}"></i> ${productImageState.results.length} afbeeldingen · SEO ${productImageState.results.filter(item => item.seo?.ready).length}/${productImageState.results.length} klaar</span>
      <button class="btn btn-outline btn-sm" type="button" onclick="linkImagesToDossier()">Koppel aan productdossier</button>
    </div>
    <div class="product-image-grid">
      ${productImageState.results.map(result => `
        <article class="product-image-result-card" data-asset="${Number(result.asset_id)}" data-version="${Number(result.version || 1)}">
          <div class="product-image-result-visual">
            <img src="${escHtml(result.url)}" alt="${escHtml(result.metadata?.alt || result.label)}">
            <span class="product-image-result-badge ${result.status}">${escHtml(result.label)}</span>
          </div>
          <div class="product-image-result-footer">
            <div>
              <strong>${escHtml(result.label)}</strong>
              <span>Variant ${Number(result.variant)} · versie ${Number(result.version || 1)}</span>
            </div>
            <div class="product-result-buttons">
              <button class="btn btn-outline btn-sm" type="button" onclick="openAddProductImageStyle(${Number(result.asset_id)})" ${result.in_style_library ? 'disabled' : ''}><i class="fas ${result.in_style_library ? 'fa-circle-check' : 'fa-bookmark'}"></i> ${result.in_style_library ? 'In stijlbibliotheek' : 'Voeg toe aan stijlbibliotheek'}</button>
              <button class="btn btn-outline btn-sm" type="button" onclick="toggleProductImageRefinement(${Number(result.asset_id)})" ${result.refinement_status !== 'idle' ? 'disabled' : ''}><i class="fas ${result.refinement_status !== 'idle' ? 'fa-spinner fa-spin' : 'fa-pen'}"></i> ${result.refinement_status !== 'idle' ? 'Wordt aangepast…' : 'Deze foto aanpassen'}</button>
              <button class="btn btn-outline btn-sm" type="button" onclick="openProductImageMetadata(${Number(result.asset_id)})">${result.seo?.ready ? 'SEO-gegevens ✓' : ['queued', 'processing'].includes(result.seo?.status) ? 'SEO wordt gemaakt…' : 'SEO niet afgerond'}</button>
              <a class="btn btn-primary btn-sm" href="${escHtml(result.download_url)}" onclick="return prepareProductImageDownload(event, ${Number(result.asset_id)})"><i class="fas fa-download"></i> Download WEBP</a>
              ${result.original_download_url ? `<a class="btn btn-outline btn-sm" href="${escHtml(result.original_download_url)}" onclick="return prepareProductImageDownload(event, ${Number(result.asset_id)})">Origineel PNG</a>` : ''}
            </div>
          </div>
          ${!result.seo?.ready ? '<p class="product-refine-error">Foto opgeslagen en downloadbaar. SEO nog niet afgerond: de WEBP krijgt tijdelijk een technische bestandsnaam. Rond de SEO af vóór publicatie.</p>' : ''}
          ${result.needs_label_review ? `<label class="product-label-warning"><input type="checkbox" id="product-label-approved-${Number(result.asset_id)}"><span><strong>Etiketcontrole verplicht.</strong> Ik heb iedere letter, het logo en de kleuren vergeleken met de echte referentiefoto.</span></label>` : ''}
          ${result.refinement_error ? `<div class="product-refine-error">${escHtml(result.refinement_error)}</div>` : ''}
          <div class="product-refinement hidden" id="product-refinement-${Number(result.asset_id)}">
            <label for="product-refinement-text-${Number(result.asset_id)}">Wat wil je alleen aan deze foto veranderen?</label>
            <textarea id="product-refinement-text-${Number(result.asset_id)}" rows="3" maxlength="1200" placeholder="Bijvoorbeeld: maak de steak medium en de korst krokanter"></textarea>
            <div><button class="btn btn-primary btn-sm" type="button" onclick="refineProductImage(${Number(result.asset_id)})"><i class="fas fa-wand-magic-sparkles"></i> Alleen deze foto aanpassen</button>${Number(result.version || 1) > 1 ? `<button class="btn btn-outline btn-sm" type="button" onclick="openProductImageHistory(${Number(result.asset_id)})"><i class="fas fa-clock-rotate-left"></i> Eerdere versies</button>` : ''}</div>
          </div>
        </article>
      `).join('')}
    </div>`;
  productImageState.results.forEach(result => {
    const id = Number(result.asset_id);
    const draft = drafts.get(`${id}:${Number(result.version || 1)}`);
    if (!draft) return;
    const checkbox = document.getElementById(`product-label-approved-${id}`);
    if (checkbox) checkbox.checked = !!draft.approved;
    const input = document.getElementById(`product-refinement-text-${id}`);
    if (input) input.value = draft.text;
    if (draft.open) document.getElementById(`product-refinement-${id}`)?.classList.remove('hidden');
  });
  container.classList.remove('hidden');
}

function openProductImageMetadata(assetId) {
  return openImageSeoEditor(assetId);
}

function prepareProductImageDownload(event, assetId) {
  const result = productImageState.results.find(item => Number(item.asset_id) === Number(assetId));
  if (!result) {
    event.preventDefault();
    return false;
  }
  return result.needs_label_review ? confirmProductLabelReview(event, assetId) : true;
}

async function linkImagesToDossier() {
  const dossiers = await api('/api/product-dossiers'); if (!Array.isArray(dossiers)) return;
  if (!dossiers.length) { toast('Maak eerst een productdossier in de Productstudio.', 'error'); return; }
  openModal('Foto’s koppelen aan een product', `<div class="form-group"><label for="image-link-dossier">Productdossier</label><select id="image-link-dossier">${dossiers.map(item => `<option value="${escHtml(item.id)}">${escHtml(item.product_name)}</option>`).join('')}</select></div><p>De complete fotoset blijft ook in Afbeeldingen beschikbaar.</p>`, '<button class="btn btn-outline" onclick="closeModal()">Annuleren</button><button class="btn btn-primary" onclick="saveImagesDossierLink()">Koppelen</button>');
}

async function saveImagesDossierLink() {
  const id = productImageState.completedRequestId || productImageState.requestId;
  const result = await api(`/api/images/requests/${id}/link-dossier`, {method:'POST',body:{product_dossier_id:document.getElementById('image-link-dossier').value}});
  if (result) { closeModal(); toast('Fotoset gekoppeld aan het productdossier.', 'success'); }
}

async function copyProductImageMetadata(assetId, key) {
  const metadata = productImageState.results.find(item => Number(item.asset_id) === assetId)?.metadata; if (!metadata) return;
  const value = key === 'all' ? JSON.stringify(metadata, null, 2) : metadata[key];
  await navigator.clipboard.writeText(value); toast('Afbeeldingsgegevens gekopieerd.', 'success');
}

function openAddProductImageStyle(assetId) {
  const result = productImageState.results.find(item => Number(item.asset_id) === Number(assetId));
  if (!result || result.in_style_library) return;

  if (result.needs_label_review && !document.getElementById(`product-label-approved-${assetId}`)?.checked) {
    toast('Controleer eerst het volledige etiket en vink de controle aan.', 'error');
    return;
  }

  const productName = productImageState.context?.product_name
    || document.getElementById('product-image-name')?.value.trim()
    || '';
  openModal('Toevoegen aan stijlbibliotheek', `
    <div class="product-style-library-intro">
      <i class="fas fa-bookmark"></i>
      <div><strong>Gebruik deze perfecte foto bij volgende opdrachten</strong><p>De foto wordt alleen hergebruikt voor hetzelfde product, dezelfde beeldsoort en dezelfde variantstijl. De actuele echte productfoto blijft leidend voor vorm en hoeveelheid.</p></div>
    </div>
    <div class="form-group">
      <label for="product-style-library-name">Productnaam *</label>
      <input id="product-style-library-name" type="text" maxlength="160" value="${escHtml(productName)}" placeholder="Bijvoorbeeld Black Angus brisket">
      <small>${escHtml(result.label)} · variant ${Number(result.variant)} · versie ${Number(result.version || 1)}</small>
    </div>
  `, `
    <button class="btn btn-outline" type="button" onclick="closeModal()">Annuleren</button>
    <button class="btn btn-primary" id="save-product-style-reference" type="button" onclick="saveProductImageStyle(${assetId})"><i class="fas fa-bookmark"></i> Toevoegen</button>
  `);
  document.getElementById('product-style-library-name')?.focus();
}

async function saveProductImageStyle(assetId) {
  const requestId = productImageState.completedRequestId;
  const input = document.getElementById('product-style-library-name');
  const button = document.getElementById('save-product-style-reference');
  const productName = input?.value.trim() || '';
  if (!requestId || productName.length < 2) {
    toast('Vul een geldige productnaam in.', 'error');
    input?.focus();
    return;
  }

  if (button) {
    button.disabled = true;
    button.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Toevoegen…';
  }

  try {
    const saved = await api(`/api/images/requests/${encodeURIComponent(requestId)}/assets/${assetId}/style-library`, {
      method: 'POST', body: { product_name: productName },
    });
    if (!saved?.saved) return;

    const result = productImageState.results.find(item => Number(item.asset_id) === Number(assetId));
    if (result) result.in_style_library = true;
    closeModal();
    renderProductImageResults();
    toast(`Foto toegevoegd aan de stijlbibliotheek voor ${productName}.`, 'success');
  } catch (error) {
    toast(error.message || 'De foto kon niet aan de stijlbibliotheek worden toegevoegd.', 'error');
    if (button) {
      button.disabled = false;
      button.innerHTML = '<i class="fas fa-bookmark"></i> Toevoegen';
    }
  }
}

function toggleProductImageRefinement(assetId) {
  document.getElementById(`product-refinement-${assetId}`)?.classList.toggle('hidden');
}

function confirmProductLabelReview(event, assetId) {
  if (document.getElementById(`product-label-approved-${assetId}`)?.checked) return true;
  event.preventDefault();
  toast('Controleer eerst het volledige etiket en vink de controle aan.', 'error');
  return false;
}

async function refineProductImage(assetId) {
  const requestId = productImageState.completedRequestId;
  const textarea = document.getElementById(`product-refinement-text-${assetId}`);
  const instruction = textarea?.value.trim() || '';
  if (!requestId || instruction.length < 5) {
    toast('Beschrijf eerst duidelijk wat je aan deze foto wilt veranderen.', 'error');
    textarea?.focus();
    return;
  }

  try {
    const started = await api(`/api/images/requests/${encodeURIComponent(requestId)}/assets/${assetId}/refine`, {
      method: 'POST', body: { instruction },
    });
    if (!started) return;
    const result = productImageState.results.find(item => Number(item.asset_id) === Number(assetId));
    if (result) result.refinement_status = 'queued';
    renderProductImageResults();
    toast('Alleen de gekozen foto wordt nu aangepast.', 'success');
    pollProductImageRefinement(requestId, assetId, Number(result?.version || 1));
  } catch (error) {
    toast(error.message || 'De aanpassing kon niet worden gestart.', 'error');
  }
}

async function pollProductImageRefinement(requestId, assetId, oldVersion) {
  try {
    const data = await api(`/api/images/requests/${encodeURIComponent(requestId)}`);
    if (!data) return;
    productImageState.results = data.results || [];
    const selected = productImageState.results.find(item => Number(item.asset_id) === Number(assetId));
    renderProductImageResults();
    if (selected?.refinement_error) {
      toast(selected.refinement_error, 'error');
      return;
    }
    if (selected?.refinement_status !== 'idle' || Number(selected?.version || 1) === oldVersion) {
      setTimeout(() => pollProductImageRefinement(requestId, assetId, oldVersion), 2500);
      return;
    }
    if (['queued', 'processing'].includes(selected?.seo?.status)) {
      setTimeout(() => pollProductImageRefinement(requestId, assetId, oldVersion), 2500);
      return;
    }
    if (!productImagesSeoReady([selected])) {
      toast('De aangepaste foto is bewaard, maar de SEO is nog niet afgerond. Open de SEO bij deze foto.', 'error');
      return;
    }
    toast('De gekozen foto en alle SEO-velden zijn klaar. De andere foto’s zijn ongewijzigd.', 'success');
  } catch (error) {
    setTimeout(() => pollProductImageRefinement(requestId, assetId, oldVersion), 5000);
  }
}

async function openProductImageHistory(assetId) {
  const requestId = productImageState.completedRequestId;
  if (!requestId) return;
  try {
    const data = await api(`/api/images/requests/${encodeURIComponent(requestId)}/assets/${assetId}/revisions`);
    if (!data) return;
    const revisions = Array.isArray(data?.revisions) ? data.revisions : [];
    openModal('Eerdere versies', revisions.length ? `
      <div class="product-version-list">${revisions.map(revision => `
        <div><span><strong>Versie ${Number(revision.version)}</strong><small>${escHtml(revision.instruction || 'Oorspronkelijke foto')}</small></span><button class="btn btn-outline btn-sm" type="button" onclick="restoreProductImageVersion(${assetId}, ${Number(revision.id)})">Herstel deze versie</button></div>`).join('')}</div>
    ` : '<p>Er zijn nog geen eerdere versies.</p>', '<button class="btn btn-outline" type="button" onclick="closeModal()">Sluiten</button>');
  } catch (error) {
    toast('De eerdere versies konden niet worden geladen.', 'error');
  }
}

async function restoreProductImageVersion(assetId, revisionId) {
  const requestId = productImageState.completedRequestId;
  if (!requestId) return;
  try {
    const restored = await api(`/api/images/requests/${encodeURIComponent(requestId)}/assets/${assetId}/revisions/${revisionId}/restore`, { method: 'POST', body: {} });
    if (!restored) return;
    const data = await api(`/api/images/requests/${encodeURIComponent(requestId)}`);
    productImageState.results = data?.results || [];
    closeModal();
    renderProductImageResults();
    toast('De gekozen versie is hersteld.', 'success');
  } catch (error) {
    toast('Deze versie kon niet worden hersteld.', 'error');
  }
}

function initDropzone() {
  const dropzone = document.getElementById('converter-dropzone');
  if (!dropzone) return;

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });

  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('dragover');
  });

  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    handleConverterFiles(e.dataTransfer.files);
  });
}

function handleConverterFiles(fileList) {
  const allowed = ['image/jpeg', 'image/png', 'image/gif', 'image/bmp', 'image/tiff', 'image/webp', 'application/pdf'];

  for (const file of fileList) {
    if (!allowed.includes(file.type)) {
      toast(`${file.name}: niet ondersteund formaat`, 'error');
      continue;
    }
    if (file.size > 25 * 1024 * 1024) {
      toast(`${file.name}: bestand te groot (max 25MB)`, 'error');
      continue;
    }
    // Avoid duplicates
    if (converterState.files.find(f => f.name === file.name && f.size === file.size)) continue;
    converterState.files.push(file);
  }

  renderFileList();

  // Reset file input
  const input = document.getElementById('converter-file-input');
  if (input) input.value = '';
}

function renderFileList() {
  const list = document.getElementById('converter-file-list');
  const actions = document.getElementById('converter-actions');

  if (converterState.files.length === 0) {
    list.innerHTML = '';
    actions.style.display = 'none';
    return;
  }

  actions.style.display = 'flex';

  list.innerHTML = converterState.files.map((f, i) => {
    const ext = f.name.split('.').pop().toUpperCase();
    const size = formatFileSize(f.size);
    const icon = f.type === 'application/pdf' ? 'fa-file-pdf' : 'fa-file-image';
    const preview = f.type.startsWith('image/') ? URL.createObjectURL(f) : null;

    return `
      <div class="converter-file-item">
        ${preview ? `<img src="${preview}" class="converter-file-preview" alt="">` :
          `<div class="converter-file-icon"><i class="fas ${icon}"></i></div>`}
        <div class="converter-file-info">
          <span class="converter-file-name">${escHtml(f.name)}</span>
          <span class="converter-file-meta">
            <span class="converter-file-badge">${ext}</span>
            ${size}
          </span>
        </div>
        <span class="converter-file-arrow"><i class="fas fa-arrow-right"></i></span>
        <span class="converter-file-target">
          <span class="converter-file-badge webp">WEBP</span>
        </span>
        <button class="btn-icon" onclick="removeConverterFile(${i})" title="Verwijderen">
          <i class="fas fa-times"></i>
        </button>
      </div>
    `;
  }).join('');
}

function removeConverterFile(index) {
  converterState.files.splice(index, 1);
  renderFileList();
}

function clearConverter() {
  converterState.files = [];
  converterState.results = [];
  converterState.seoData = {};
  renderFileList();
  document.getElementById('converter-results').style.display = 'none';
}

async function startConversion() {
  if (converterState.files.length === 0) return;
  if (converterState.converting) return;

  converterState.converting = true;
  const btn = document.getElementById('convert-btn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Bezig met converteren...';

  const quality = document.getElementById('converter-quality').value;

  const formData = new FormData();
  for (const file of converterState.files) {
    formData.append('bestanden[]', file);
  }
  formData.append('quality', quality);

  try {
    const headers = {};
    const xsrfToken = typeof getCookie === 'function' ? getCookie('XSRF-TOKEN') : null;
    if (xsrfToken) headers['X-XSRF-TOKEN'] = xsrfToken;

    const res = await fetch('/api/convert/webp', {
      method: 'POST',
      headers,
      body: formData,
    });

    if (res.status === 401) {
      showLogin();
      return;
    }

    const data = await res.json();

    if (!res.ok) {
      toast(data.error || 'Conversie mislukt', 'error');
      return;
    }

    converterState.results = data.results;
    converterState.seoData = {};
    renderResults();
    const failed = data.results.filter(result => result.error).length;
    toast(failed ? `${failed} bestand(en) konden niet worden geconverteerd. Bekijk de foutmelding.` : 'Conversie voltooid!', failed ? 'error' : 'success');
  } catch (err) {
    toast('Er ging iets mis bij de conversie', 'error');
  } finally {
    converterState.converting = false;
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-sync-alt"></i> Converteer naar WEBP';
  }
}

// ========== SEO Metadata Generator ==========

function generateSlug(text) {
  return text
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // Remove accents
    .replace(/[^a-z0-9\s-]/g, '') // Remove special chars
    .trim()
    .replace(/\s+/g, '-') // Spaces to hyphens
    .replace(/-+/g, '-') // Multiple hyphens to single
    .replace(/^-|-$/g, ''); // Trim hyphens
}

function generateTitel(text) {
  // Remove stopwoorden but keep first letter capitalized
  const woorden = text.split(/\s+/);
  const filtered = woorden.filter(w => !NL_STOPWOORDEN.includes(w.toLowerCase()));
  if (filtered.length === 0) return text; // Fallback if all words are stop words
  // Capitalize first letter of first word
  const result = filtered.join(' ');
  return result.charAt(0).toUpperCase() + result.slice(1);
}

function generateBestandsnaam(text) {
  // Remove stopwoorden, then slugify
  const woorden = text.toLowerCase().split(/\s+/);
  const filtered = woorden.filter(w => !NL_STOPWOORDEN.includes(w));
  if (filtered.length === 0) return generateSlug(text); // Fallback
  return generateSlug(filtered.join(' '));
}

// Productcategorieën en bijbehorende SEO-zinnen voor BBQuality
const PRODUCT_CATEGORIEEN = {
  rub: {
    keywords: ['rub', 'kruidenmix', 'kruiden', 'seasoning', 'spice'],
    templates: [
      '{product} is een premium kruidenmix van BBQuality, zorgvuldig samengesteld voor de echte BBQ-liefhebber.',
      'Deze kruidenmix is zorgvuldig samengesteld met hoogwaardige ingrediënten voor een optimale smaakbeleving.',
      'Ideaal voor zowel de beginnende als de ervaren pitmaster.'
    ],
    vleesTypes: {
      'pork': 'varkensvlees. Perfect voor ribs, pulled pork en andere low & slow bereidingen.',
      'beef': 'rundvlees. Uitstekend geschikt voor steaks, burgers en brisket.',
      'chicken': 'kip. Geeft een heerlijke smaak aan chicken wings, drumsticks en hele kippen.',
      'kip': 'kip. Geeft een heerlijke smaak aan chicken wings, drumsticks en hele kippen.',
      'varken': 'varkensvlees. Perfect voor ribs, pulled pork en andere low & slow bereidingen.',
      'rund': 'rundvlees. Uitstekend geschikt voor steaks, burgers en brisket.',
      'all': 'diverse soorten vlees en groenten van de BBQ.'
    }
  },
  saus: {
    keywords: ['saus', 'sauce', 'glaze', 'marinade', 'bbq saus', 'hot sauce'],
    templates: [
      '{product} is een smaakvolle saus van BBQuality, perfect als dip, marinade of finishing sauce.',
      'Deze saus is gemaakt met zorgvuldig geselecteerde ingrediënten voor een authentieke BBQ-smaak.',
      'Verkrijgbaar bij BBQuality voor de ultieme BBQ-ervaring.'
    ]
  },
  vlees: {
    keywords: ['burger', 'patty', 'steak', 'ribs', 'pulled', 'worst', 'sausage', 'filet', 'vlees', 'biefstuk', 'entrecote', 'ribeye', 'spareribs', 'chicken', 'wings', 'drumsticks', 'kip', 'gehakt', 'lam', 'lamb'],
    templates: [
      '{product} van BBQuality, geselecteerd voor de beste kwaliteit en smaak.',
      'Dit premium vleesproduct is ideaal voor bereiding op de BBQ of in de oven.',
      'Verkrijgbaar bij BBQuality, uw specialist in kwaliteitsvlees en BBQ-producten.'
    ],
    bereidingTips: {
      'burger': 'Ideaal om te bereiden op een hete grill voor een krokant korstje en sappig resultaat.',
      'patty': 'Ideaal om te bereiden op een hete grill voor een krokant korstje en sappig resultaat.',
      'steak': 'Het beste resultaat bereikt u door het vlees op kamertemperatuur te brengen voor het grillen.',
      'biefstuk': 'Het beste resultaat bereikt u door het vlees op kamertemperatuur te brengen voor het grillen.',
      'entrecote': 'Het beste resultaat bereikt u door het vlees op kamertemperatuur te brengen voor het grillen.',
      'ribeye': 'Het beste resultaat bereikt u door het vlees op kamertemperatuur te brengen voor het grillen.',
      'ribs': 'Perfect voor de low & slow bereiding op de BBQ of smoker.',
      'spareribs': 'Perfect voor de low & slow bereiding op de BBQ of smoker.',
      'pulled': 'Uitermate geschikt voor de low & slow bereiding, ideaal als pulled meat.',
      'worst': 'Heerlijk vers van de grill, perfect als onderdeel van een BBQ-maaltijd.',
      'sausage': 'Heerlijk vers van de grill, perfect als onderdeel van een BBQ-maaltijd.',
      'chicken': 'Heerlijk van de grill of uit de smoker, met een krokant velletje en mals vlees.',
      'wings': 'Heerlijk van de grill of uit de smoker, met een krokant velletje en mals vlees.',
      'drumsticks': 'Heerlijk van de grill of uit de smoker, met een krokant velletje en mals vlees.',
      'kip': 'Heerlijk van de grill of uit de smoker, met een krokant velletje en mals vlees.',
      'filet': 'Een premium stuk vlees dat uitstekend tot zijn recht komt op de BBQ.',
    }
  },
  accessoire: {
    keywords: ['grill', 'smoker', 'thermometer', 'tang', 'rooster', 'houtskool', 'briketten', 'aansteker', 'handschoen', 'plank', 'snijplank', 'mes', 'schort', 'handschoenen'],
    templates: [
      '{product} is een hoogwaardig BBQ-accessoire, verkrijgbaar bij BBQuality.',
      'Dit product is onmisbaar voor iedere BBQ-liefhebber die waarde hecht aan kwaliteit.',
      'Ontdek het volledige assortiment BBQ-accessoires bij BBQuality.'
    ]
  }
};

function detectProductCategorie(tekst) {
  const lower = tekst.toLowerCase();
  for (const [cat, info] of Object.entries(PRODUCT_CATEGORIEEN)) {
    for (const kw of info.keywords) {
      if (lower.includes(kw)) return cat;
    }
  }
  return null; // Geen specifieke categorie herkend
}

function detectVleesType(tekst) {
  const lower = tekst.toLowerCase();
  const types = PRODUCT_CATEGORIEEN.rub.vleesTypes;
  for (const type of Object.keys(types)) {
    if (type !== 'all' && lower.includes(type)) return type;
  }
  return 'all';
}

function extractProductNaam(tekst) {
  // Maak een nette productnaam van de alt-tekst
  let naam = tekst.trim();

  // Verwijder gewicht-patronen inclusief voorafgaand "van" zoals "van 150 gram", "150g", "200gr"
  naam = naam.replace(/\b(van\s+)?\d+\s*(g|gr|gram|kg|kilogram|ml|liter|l|cl|stuks?|st)\b/gi, '').trim();

  // Verwijder locatie-indicaties achteraan zoals "op een houten plank", "op de tafel"
  naam = naam.replace(/\s+(op\s+(een|de|het)\s+.+)$/i, '').trim();

  // Verwijder dubbele spaties en losse lidwoorden aan het einde
  naam = naam.replace(/\s+/g, ' ').trim();
  naam = naam.replace(/\s+(van|op|in|met|voor|aan)$/i, '').trim();

  // Capitalize
  naam = naam.charAt(0).toUpperCase() + naam.slice(1);

  return naam;
}

function extractGewicht(tekst) {
  const match = tekst.match(/\b(\d+)\s*(g|gr|gram|kg|kilogram|ml|liter|l|cl|stuks?|st)\b/i);
  if (match) {
    const waarde = match[1];
    let eenheid = match[2].toLowerCase();
    // Normaliseer eenheid
    if (eenheid === 'g' || eenheid === 'gr') eenheid = 'gram';
    if (eenheid === 'kg') eenheid = 'kilogram';
    if (eenheid === 'st') eenheid = 'stuks';
    return `${waarde} ${eenheid}`;
  }
  return null;
}

function detectBereidingTip(tekst, catInfo) {
  if (!catInfo.bereidingTips) return null;
  const lower = tekst.toLowerCase();
  for (const [keyword, tip] of Object.entries(catInfo.bereidingTips)) {
    if (lower.includes(keyword)) return tip;
  }
  return null;
}

function generateBeschrijving(altTekst) {
  const categorie = detectProductCategorie(altTekst);
  const productNaam = extractProductNaam(altTekst);
  const gewicht = extractGewicht(altTekst);

  let beschrijving = '';

  if (categorie && PRODUCT_CATEGORIEEN[categorie]) {
    const catInfo = PRODUCT_CATEGORIEEN[categorie];

    // Eerste zin: productintroductie
    beschrijving = catInfo.templates[0].replace('{product}', productNaam);

    // Bij rubs: voeg vleestype-specifieke info toe
    if (categorie === 'rub') {
      const vleesType = detectVleesType(altTekst);
      const vleesInfo = catInfo.vleesTypes[vleesType] || catInfo.vleesTypes['all'];
      beschrijving = beschrijving.replace(/\.$/, '') + ', speciaal ontwikkeld voor ' + vleesInfo;
    }

    // Bij vlees: voeg bereidingstip toe
    if (categorie === 'vlees') {
      const tip = detectBereidingTip(altTekst, catInfo);
      if (tip) {
        beschrijving += ' ' + tip;
      }
    }

    // Gewicht toevoegen indien gevonden
    if (gewicht) {
      beschrijving += ` Inhoud: ${gewicht}.`;
    }

    // Tweede zin toevoegen
    if (catInfo.templates[1]) {
      beschrijving += ' ' + catInfo.templates[1];
    }
  } else {
    // Generieke beschrijving wanneer categorie niet herkend wordt
    beschrijving = `${productNaam} van BBQuality. `;
    if (gewicht) {
      beschrijving += `Inhoud: ${gewicht}. `;
    }
    beschrijving += 'Dit product is verkrijgbaar bij BBQuality, uw specialist in BBQ-producten en accessoires.';
  }

  // Zorg dat de beschrijving netjes eindigt
  beschrijving = beschrijving.replace(/\s+/g, ' ').trim();
  if (!beschrijving.endsWith('.')) beschrijving += '.';

  return beschrijving;
}

function generateSeoFromDescription(beschrijving, index) {
  const trimmed = beschrijving.trim();
  if (!trimmed) {
    converterState.seoData[index] = null;
    return null;
  }

  // Behoud handmatig aangepaste beschrijving als de gebruiker die heeft bewerkt
  const existing = converterState.seoData[index];
  const titel = generateTitel(trimmed);
  const autoBeschrijving = generateBeschrijving(trimmed);

  const data = {
    altTekst: trimmed, // Natuurlijke taal, ongewijzigd
    titel: titel,
    bestandsnaam: generateBestandsnaam(trimmed) + '.webp',
    beschrijving: existing && existing._handmatigBewerkt ? existing.beschrijving : autoBeschrijving,
    _handmatigBewerkt: existing ? existing._handmatigBewerkt : false,
  };

  converterState.seoData[index] = data;
  return data;
}

function onSeoDescriptionInput(index) {
  const input = document.getElementById(`seo-input-${index}`);
  if (!input) return;

  const beschrijving = input.value;
  const data = generateSeoFromDescription(beschrijving, index);
  const container = document.getElementById(`seo-fields-${index}`);

  if (!data) {
    container.innerHTML = '<p style="color:var(--text-light);font-size:13px;padding:8px 0;">Voer een beschrijving in om SEO-velden te genereren</p>';
    return;
  }

  // Count characters for alt text indicator
  const altLen = data.altTekst.length;
  const altColor = altLen <= 125 ? 'var(--success)' : 'var(--danger)';

  container.innerHTML = `
    <div class="seo-field-row">
      <div class="seo-field">
        <div class="seo-field-label">
          <i class="fas fa-file"></i> Bestandsnaam
        </div>
        <div class="seo-field-value-wrap">
          <input type="text" class="seo-field-input" id="seo-filename-${index}" value="${escHtml(data.bestandsnaam)}" onchange="updateSeoField(${index}, 'bestandsnaam', this.value)">
          <button class="seo-copy-btn" onclick="copySeoField(this, 'seo-filename-${index}')" title="Kopieer">
            <i class="fas fa-copy"></i>
          </button>
        </div>
      </div>
      <div class="seo-field">
        <div class="seo-field-label">
          <i class="fas fa-universal-access"></i> Alternatieve tekst
          <span class="seo-char-count" style="color:${altColor}">${altLen}/125</span>
        </div>
        <div class="seo-field-value-wrap">
          <input type="text" class="seo-field-input" id="seo-alt-${index}" value="${escHtml(data.altTekst)}" onchange="updateSeoField(${index}, 'altTekst', this.value)">
          <button class="seo-copy-btn" onclick="copySeoField(this, 'seo-alt-${index}')" title="Kopieer">
            <i class="fas fa-copy"></i>
          </button>
        </div>
      </div>
      <div class="seo-field">
        <div class="seo-field-label">
          <i class="fas fa-heading"></i> Titel
        </div>
        <div class="seo-field-value-wrap">
          <input type="text" class="seo-field-input" id="seo-title-${index}" value="${escHtml(data.titel)}" onchange="updateSeoField(${index}, 'titel', this.value)">
          <button class="seo-copy-btn" onclick="copySeoField(this, 'seo-title-${index}')" title="Kopieer">
            <i class="fas fa-copy"></i>
          </button>
        </div>
      </div>
      <div class="seo-field">
        <div class="seo-field-label">
          <i class="fas fa-align-left"></i> Beschrijving
        </div>
        <div class="seo-field-value-wrap">
          <textarea class="seo-field-textarea" id="seo-desc-${index}" rows="3"
            placeholder="Schrijf een uitgebreide beschrijving van het product of de afbeelding..."
            onchange="updateSeoBeschrijving(${index}, this.value)"
            oninput="updateSeoBeschrijving(${index}, this.value)">${escHtml(data.beschrijving)}</textarea>
          <button class="seo-copy-btn" onclick="copySeoFieldTextarea(this, 'seo-desc-${index}')" title="Kopieer">
            <i class="fas fa-copy"></i>
          </button>
        </div>
      </div>
    </div>
  `;
}

function updateSeoField(index, field, value) {
  if (!converterState.seoData[index]) return;
  converterState.seoData[index][field] = value;
}

function updateSeoBeschrijving(index, value) {
  if (!converterState.seoData[index]) return;
  converterState.seoData[index].beschrijving = value;
  converterState.seoData[index]._handmatigBewerkt = true;
}

function copySeoField(btn, inputId) {
  const input = document.getElementById(inputId);
  if (!input) return;

  navigator.clipboard.writeText(input.value).then(() => {
    const origIcon = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-check"></i>';
    btn.classList.add('copied');
    setTimeout(() => {
      btn.innerHTML = origIcon;
      btn.classList.remove('copied');
    }, 1500);
  }).catch(() => {
    // Fallback: select and copy
    input.select();
    document.execCommand('copy');
    const origIcon = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-check"></i>';
    btn.classList.add('copied');
    setTimeout(() => {
      btn.innerHTML = origIcon;
      btn.classList.remove('copied');
    }, 1500);
  });
}

function copySeoFieldTextarea(btn, textareaId) {
  const textarea = document.getElementById(textareaId);
  if (!textarea) return;

  navigator.clipboard.writeText(textarea.value).then(() => {
    const origIcon = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-check"></i>';
    btn.classList.add('copied');
    setTimeout(() => {
      btn.innerHTML = origIcon;
      btn.classList.remove('copied');
    }, 1500);
  }).catch(() => {
    textarea.select();
    document.execCommand('copy');
    const origIcon = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-check"></i>';
    btn.classList.add('copied');
    setTimeout(() => {
      btn.innerHTML = origIcon;
      btn.classList.remove('copied');
    }, 1500);
  });
}

function copyAllSeoFields(index) {
  const data = converterState.seoData[index];
  if (!data) {
    toast('Voer eerst een beschrijving in', 'error');
    return;
  }

  const text = `Bestandsnaam: ${data.bestandsnaam}\nAlternatieve tekst: ${data.altTekst}\nTitel: ${data.titel}\nBeschrijving: ${data.beschrijving || '(nog niet ingevuld)'}`;

  navigator.clipboard.writeText(text).then(() => {
    toast('Alle SEO-velden gekopieerd!', 'success');
  }).catch(() => {
    toast('Kopiëren mislukt', 'error');
  });
}

// ========== Results Rendering ==========

function renderResults() {
  const resultsDiv = document.getElementById('converter-results');
  const resultsList = document.getElementById('converter-results-list');
  const statsDiv = document.getElementById('converter-stats');

  resultsDiv.style.display = 'block';

  const successResults = converterState.results.filter(r => !r.error);
  const errorResults = converterState.results.filter(r => r.error);

  resultsList.innerHTML = converterState.results.map((r, i) => {
    if (r.error) {
      return `
        <div class="converter-result-item error">
          <div class="converter-result-icon error">
            <i class="fas fa-exclamation-circle"></i>
          </div>
          <div class="converter-result-info">
            <span class="converter-result-name">${escHtml(r.origineel)}</span>
            <span class="converter-result-error">${escHtml(r.error)}</span>
          </div>
        </div>
      `;
    }

    return `
      <div class="converter-result-card">
        <div class="converter-result-item">
          <div class="converter-result-icon success">
            <i class="fas fa-check-circle"></i>
          </div>
          <div class="converter-result-info">
            <span class="converter-result-name">${escHtml(r.origineel)}</span>
            <span class="converter-result-meta">
              ${formatFileSize(r.origineel_grootte)} <i class="fas fa-arrow-right" style="font-size:10px;margin:0 6px;color:var(--text-light)"></i> ${formatFileSize(r.geconverteerd_grootte)}
              <span class="converter-result-saving ${r.besparing > 0 ? 'positive' : 'negative'}">
                ${r.besparing > 0 ? '-' : '+'}${Math.abs(r.besparing)}%
              </span>
              <span style="color:var(--text-light)">${r.breedte}x${r.hoogte}px</span>
            </span>
          </div>
          <div class="converter-download-btns">
            <button class="btn btn-sm btn-primary" onclick="downloadWebpFile(${i})" title="Download afbeelding + kopieer SEO-data naar klembord">
              <i class="fas fa-download"></i> Download
            </button>
            <button class="btn btn-sm btn-outline" onclick="downloadSeoMetadataFile(${i})" title="Download SEO-metadata als tekstbestand">
              <i class="fas fa-file-alt"></i>
            </button>
          </div>
        </div>

        <!-- SEO Metadata Section -->
        <div class="seo-section">
          <div class="seo-section-header">
            <span class="seo-section-title"><i class="fas fa-search"></i> WordPress SEO Metadata</span>
            <button class="btn btn-sm btn-outline" onclick="copyAllSeoFields(${i})">
              <i class="fas fa-clipboard-list"></i> Kopieer alles
            </button>
          </div>
          <div class="seo-description-input-wrap">
            <label class="seo-input-label">Beschrijf deze afbeelding in een natuurlijke zin:</label>
            <input type="text" class="seo-description-input" id="seo-input-${i}"
              placeholder="bijv. Gegaarde beef burger patty van 150 gram op een houten plank"
              oninput="onSeoDescriptionInput(${i})"
              maxlength="200">
            <span class="seo-input-hint">Tip: Gebruik een duidelijke, beschrijvende zin. De SEO-velden worden automatisch gegenereerd.</span>
          </div>
          <div id="seo-fields-${i}" class="seo-generated-fields">
            <p style="color:var(--text-light);font-size:13px;padding:8px 0;">Voer een beschrijving in om SEO-velden te genereren</p>
          </div>
        </div>
      </div>
    `;
  }).join('');

  // Stats
  if (successResults.length > 0) {
    const totalOriginal = successResults.reduce((s, r) => s + r.origineel_grootte, 0);
    const totalConverted = successResults.reduce((s, r) => s + r.geconverteerd_grootte, 0);
    const totalSaving = Math.round((1 - totalConverted / totalOriginal) * 100);

    statsDiv.innerHTML = `
      <div class="converter-stat">
        <span class="converter-stat-value">${successResults.length}</span>
        <span class="converter-stat-label">Bestanden geconverteerd</span>
      </div>
      <div class="converter-stat">
        <span class="converter-stat-value">${formatFileSize(totalOriginal)}</span>
        <span class="converter-stat-label">Originele grootte</span>
      </div>
      <div class="converter-stat">
        <span class="converter-stat-value">${formatFileSize(totalConverted)}</span>
        <span class="converter-stat-label">Na conversie</span>
      </div>
      <div class="converter-stat">
        <span class="converter-stat-value ${totalSaving > 0 ? 'positive' : ''}">${totalSaving > 0 ? '-' : '+'}${Math.abs(totalSaving)}%</span>
        <span class="converter-stat-label">Besparing</span>
      </div>
      ${errorResults.length > 0 ? `
        <div class="converter-stat">
          <span class="converter-stat-value" style="color:var(--danger)">${errorResults.length}</span>
          <span class="converter-stat-label">Mislukt</span>
        </div>
      ` : ''}
    `;
  }

  // Scroll to results
  resultsDiv.scrollIntoView({ behavior: 'smooth' });
}

async function fetchAndDownloadWebp(result, downloadName) {
  const url = new URL(result.download_url, window.location.origin);
  // Ook bestaande conversieresultaten via de route zonder bestandsextensie ophalen.
  const legacyPrefix = '/api/convert/download/';
  if (url.pathname.startsWith(legacyPrefix)) {
    url.searchParams.set('bestand', decodeURIComponent(url.pathname.slice(legacyPrefix.length)));
    url.pathname = '/api/convert/download';
  }
  if (url.origin !== window.location.origin || url.pathname !== '/api/convert/download') {
    throw new Error('Ongeldige downloadlink. Converteer de afbeelding opnieuw.');
  }
  url.searchParams.set('naam', downloadName);
  const response = await fetch(url.href, { credentials: 'same-origin', headers: { Accept: 'image/webp' } });
  if (response.status === 401 || response.status === 403) throw new Error('Log opnieuw in om de afbeelding te downloaden.');
  if (!response.ok) throw new Error(response.status === 404 ? 'Het bestand is niet beschikbaar. Converteer de afbeelding opnieuw.' : 'Download mislukt. Probeer opnieuw.');
  const blob = await response.blob();
  const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  if (blob.type.split(';')[0] !== 'image/webp' || String.fromCharCode(...header.slice(0, 4)) !== 'RIFF' || String.fromCharCode(...header.slice(8, 12)) !== 'WEBP') {
    throw new Error('Geen geldig WEBP-bestand ontvangen. Converteer de afbeelding opnieuw.');
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = objectUrl;
    try { await image.decode(); } catch { throw new Error('De WEBP-afbeelding is beschadigd. Converteer deze opnieuw.'); }
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = downloadName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
  }
}

async function downloadWebpFile(index) {
  const r = converterState.results[index];
  if (!r || r.error) return;

  const seo = converterState.seoData[index];
  const downloadName = seo && seo.bestandsnaam ? seo.bestandsnaam : r.geconverteerd;

  try {
    await fetchAndDownloadWebp(r, downloadName);
  } catch (error) {
    toast(error.message || 'Download mislukt. Probeer opnieuw.', 'error');
    return;
  }

  // Kopieer automatisch SEO-metadata naar klembord als die beschikbaar is
  if (seo) {
    const metadataText = formatSeoMetadataForClipboard(seo);
    navigator.clipboard.writeText(metadataText).then(() => {
      toast('Download gestart + SEO-metadata gekopieerd naar klembord!', 'success');
    }).catch(() => {
      toast('Download gestart. Metadata kon niet naar klembord worden gekopieerd.', 'success');
    });
  } else {
    toast('Download gestart.', 'success');
  }
}

function formatSeoMetadataForClipboard(seo) {
  let text = '';
  text += `Bestandsnaam: ${seo.bestandsnaam}\n`;
  text += `Alternatieve tekst: ${seo.altTekst}\n`;
  text += `Titel: ${seo.titel}\n`;
  text += `Beschrijving: ${seo.beschrijving || ''}`;
  return text;
}

function downloadSeoMetadataFile(index) {
  const seo = converterState.seoData[index];
  if (!seo) {
    toast('Voer eerst een beschrijving in om metadata te genereren', 'error');
    return;
  }

  // Maak een nette tekst met alle WordPress metadata
  let content = '=== WordPress SEO Metadata ===\n\n';
  content += `Bestandsnaam: ${seo.bestandsnaam}\n\n`;
  content += `Alternatieve tekst:\n${seo.altTekst}\n\n`;
  content += `Titel:\n${seo.titel}\n\n`;
  content += `Beschrijving:\n${seo.beschrijving || '(niet ingevuld)'}\n`;

  // Download als .txt bestand
  const baseName = seo.bestandsnaam.replace('.webp', '');
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${baseName}-seo-metadata.txt`;
  link.click();
  URL.revokeObjectURL(url);

  toast('SEO-metadata bestand gedownload!', 'success');
}

async function downloadAllWebp() {
  let allMetadata = '';
  let downloaded = 0;
  let failed = 0;

  for (let i = 0; i < converterState.results.length; i++) {
    const r = converterState.results[i];
    if (r.error) continue;

    const seo = converterState.seoData[i];
    const downloadName = seo && seo.bestandsnaam ? seo.bestandsnaam : r.geconverteerd;

    try {
      await fetchAndDownloadWebp(r, downloadName);
      downloaded++;
    } catch (error) {
      failed++;
      toast(`${r.origineel}: ${error.message || 'Download mislukt.'}`, 'error');
      continue;
    }

    // Verzamel metadata
    if (seo) {
      allMetadata += `--- ${seo.bestandsnaam} ---\n`;
      allMetadata += formatSeoMetadataForClipboard(seo);
      allMetadata += '\n\n';
    }

    // Small delay between downloads
    await new Promise(resolve => setTimeout(resolve, 300));
  }

  // Kopieer alle metadata naar klembord
  if (allMetadata) {
    try { await navigator.clipboard.writeText(allMetadata.trim()); }
    catch { toast('SEO-metadata kon niet naar het klembord worden gekopieerd.', 'error'); }
  }
  toast(`${downloaded} download(s) gestart${failed ? `; ${failed} mislukt` : ''}.`, failed ? 'error' : 'success');
}

function formatFileSize(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}
