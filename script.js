// --- Elemen DOM ---
const imageInput = document.getElementById('imageInput');
const processAreaBtn = document.getElementById('processAreaBtn');
const downloadBtn = document.getElementById('downloadBtn');
const undoBtn = document.getElementById('undoBtn');
const canvasContainer = document.getElementById('canvas-container');
const displayCanvas = document.getElementById('displayCanvas');
const overlayContainer = document.getElementById('overlay-container');
const ctx = displayCanvas.getContext('2d');
const zoomInBtn = document.getElementById('zoomInBtn');
const zoomOutBtn = document.getElementById('zoomOutBtn');
const zoomResetBtn = document.getElementById('zoomResetBtn');
const loader = document.getElementById('loader');
const loaderText = document.getElementById('loader-text');
const opacitySlider = document.getElementById('opacitySlider');
const opacityValue = document.getElementById('opacityValue');
const langSelect = document.getElementById('langSelect');
const psmSelect = document.getElementById('psmSelect');

// --- Variabel Global ---
let originalImage = new Image();
let selectionRects = [];
let currentSelection = null;
let isSelecting = false;
let isPanning = false;
let zoomLevel = 1.0;
let panStart = { x: 0, y: 0 };
let transform = { x: 0, y: 0, };

// --- Fungsi Helper untuk Konversi Koordinat ---
function getCanvasCoordinates(e) {
    const rect = displayCanvas.getBoundingClientRect();
    const mouseXRatio = (e.clientX - rect.left) / rect.width;
    const mouseYRatio = (e.clientY - rect.top) / rect.height;
    return { x: displayCanvas.width * mouseXRatio, y: displayCanvas.height * mouseYRatio };
}

// --- Event Listeners ---
opacitySlider.addEventListener('input', (event) => {
    opacityValue.textContent = `${Math.round(event.target.value * 100)}%`;
});

imageInput.addEventListener('change', (event) => {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        originalImage.onload = () => {
            clearOverlays();
            selectionRects = [];
            
            const containerWidth = canvasContainer.clientWidth;
            const containerHeight = canvasContainer.clientHeight;
            const scaleRatio = Math.min(containerWidth / originalImage.width, containerHeight / originalImage.height);
            zoomLevel = scaleRatio;
            transform.x = 0;
            transform.y = 0;
            
            displayCanvas.width = originalImage.width;
            displayCanvas.height = originalImage.height;
            applyTransform();
            redrawCanvas();

            processAreaBtn.disabled = false;
            downloadBtn.disabled = true;
        };
        originalImage.src = e.target.result;
    };
    reader.readAsDataURL(file);
});

undoBtn.addEventListener('click', () => {
    const overlays = overlayContainer.querySelectorAll('.translation-overlay');
    if (overlays.length > 0) {
        overlays[overlays.length - 1].remove();
    } else if (selectionRects.length > 0) {
        selectionRects.pop();
        redrawCanvas();
    }
});

displayCanvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const coords = getCanvasCoordinates(e);
    for (let i = selectionRects.length - 1; i >= 0; i--) {
        if (isPointInRect(coords, selectionRects[i])) {
            selectionRects.splice(i, 1);
            redrawCanvas();
            return;
        }
    }
});

zoomInBtn.addEventListener('click', () => updateZoom(0.2));
zoomOutBtn.addEventListener('click', () => updateZoom(-0.2));
zoomResetBtn.addEventListener('click', () => {
    const changeEvent = new Event('change');
    imageInput.dispatchEvent(changeEvent);
});

displayCanvas.addEventListener('mousedown', (e) => {
    if (e.button === 2) return;
    if (e.altKey) {
        isPanning = true;
        panStart.x = e.clientX;
        panStart.y = e.clientY;
        displayCanvas.style.cursor = 'grabbing';
    } else {
        isSelecting = true;
        const coords = getCanvasCoordinates(e);
        currentSelection = { startX: coords.x, startY: coords.y, endX: coords.x, endY: coords.y };
    }
});

displayCanvas.addEventListener('mousemove', (e) => {
    if (isPanning) {
        const dx = e.clientX - panStart.x;
        const dy = e.clientY - panStart.y;
        transform.x += dx;
        transform.y += dy;
        panStart.x = e.clientX;
        panStart.y = e.clientY;
        applyTransform();
    } else if (isSelecting) {
        const coords = getCanvasCoordinates(e);
        currentSelection.endX = coords.x;
        currentSelection.endY = coords.y;
        redrawCanvas();
    }
});

displayCanvas.addEventListener('mouseup', (e) => {
    if (isPanning) {
        isPanning = false;
        displayCanvas.style.cursor = 'crosshair';
    } else if (isSelecting) {
        isSelecting = false;
        const width = Math.abs(currentSelection.endX - currentSelection.startX);
        const height = Math.abs(currentSelection.endY - currentSelection.startY);
        if (width > 5 && height > 5) {
            if (!e.shiftKey) {
                selectionRects = [];
                clearOverlays();
            }
            selectionRects.push(currentSelection);
        }
        currentSelection = null;
        redrawCanvas();
    }
});

processAreaBtn.addEventListener('click', async () => {
    if (selectionRects.length === 0) { alert("Silakan pilih satu atau lebih area pada gambar."); return; }
    try {
        processAreaBtn.disabled = true;
        showLoader(true, `Mempersiapkan ${selectionRects.length} area...`);
        clearOverlays();
        const selectedLang = langSelect.value;
        const selectedPsm = psmSelect.value;
        
        const processingPromises = selectionRects.map(async (rect, index) => {
            showLoader(true, `Menerjemahkan area ${index + 1} dari ${selectionRects.length}...`);
            const x = Math.min(rect.startX, rect.endX);
            const y = Math.min(rect.startY, rect.endY);
            const width = Math.abs(rect.endX - rect.startX);
            const height = Math.abs(rect.endY - rect.startY);
            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = width;
            tempCanvas.height = height;
            tempCanvas.getContext('2d').drawImage(originalImage, x, y, width, height, 0, 0, width, height);
            
            const result = await Tesseract.recognize(tempCanvas, selectedLang, { psm: selectedPsm });
            const contextualText = buildContextualText(result.data.lines);
            
            if (!contextualText.trim()) { return { translatedText: '', originalRect: rect }; }

            const translatedText = await translateText(contextualText, selectedLang);
            return { translatedText, originalRect: rect };
        });

        const allResults = await Promise.all(processingPromises);

        allResults.forEach(result => {
            if (result.translatedText) {
                createTranslationOverlay(result.translatedText, result.originalRect);
            }
        });

        downloadBtn.disabled = false;
    } catch (error) {
        console.error('Terjadi kesalahan:', error);
        alert(`Terjadi kesalahan: ${error.message}`);
    } finally {
        showLoader(false);
        processAreaBtn.disabled = false;
    }
});

downloadBtn.addEventListener('click', () => {
    if (!originalImage.src) return;
    alert("Harap tunggu, gambar sedang disiapkan untuk diunduh...");
    const originalCursor = displayCanvas.style.cursor;
    displayCanvas.style.cursor = 'wait';

    const currentSelections = [...selectionRects];
    selectionRects = [];
    redrawCanvas();

    const cloneContainer = document.createElement('div');
    cloneContainer.style.position = 'absolute';
    cloneContainer.style.left = '-9999px';
    cloneContainer.style.width = `${originalImage.width}px`;
    cloneContainer.style.height = `${originalImage.height}px`;

    const cloneCanvas = document.createElement('canvas');
    cloneCanvas.width = originalImage.width;
    cloneCanvas.height = originalImage.height;
    cloneCanvas.getContext('2d').drawImage(originalImage, 0, 0);
    cloneContainer.appendChild(cloneCanvas);

    const overlays = overlayContainer.querySelectorAll('.translation-overlay');
    overlays.forEach(overlay => {
        cloneContainer.appendChild(overlay.cloneNode(true));
    });

    document.body.appendChild(cloneContainer);

    setTimeout(() => {
        html2canvas(cloneContainer, {
            scale: 2,
            backgroundColor: null,
            width: originalImage.width,
            height: originalImage.height
        }).then(canvas => {
            const link = document.createElement('a');
            link.download = `hasil-terjemahan-${Date.now()}.png`;
            link.href = canvas.toDataURL('image/png');
            link.click();
        }).finally(() => {
            document.body.removeChild(cloneContainer);
            selectionRects = currentSelections;
            redrawCanvas();
            displayCanvas.style.cursor = originalCursor;
        });
    }, 100);
});


// --- Fungsi Pembantu ---
function buildContextualText(lines) {
    if (!lines || lines.length === 0) return '';
    const sortedLines = lines
        .filter(line => line.text.trim().length > 0)
        .sort((a, b) => {
            const aIsVertical = a.bbox.height > a.bbox.width * 1.5;
            if (aIsVertical) {
                const columnA = Math.floor(a.bbox.x0 / 50);
                const columnB = Math.floor(b.bbox.x0 / 50);
                if (Math.abs(columnA - columnB) > 1) return columnB < columnA ? -1 : 1;
                return a.bbox.y0 - b.bbox.y0;
            }
            const tolerance = 10;
            if (Math.abs(a.bbox.y0 - b.bbox.y0) < tolerance) return a.bbox.x0 - b.bbox.x0;
            return a.bbox.y0 - b.bbox.y0;
        });
    return sortedLines.map(line => line.text.trim()).join(' ');
}

function redrawCanvas() {
    ctx.clearRect(0, 0, displayCanvas.width, displayCanvas.height);
    if (originalImage.src) ctx.drawImage(originalImage, 0, 0);
    ctx.strokeStyle = 'red';
    ctx.lineWidth = 2;
    selectionRects.forEach(rect => {
        ctx.strokeRect(rect.startX, rect.startY, rect.endX - rect.startX, rect.endY - rect.startY);
    });
    if (currentSelection) {
        ctx.strokeRect(currentSelection.startX, currentSelection.startY, currentSelection.endX - currentSelection.startX, currentSelection.endY - currentSelection.startY);
    }
}

function updateZoom(amount) {
    const newZoomLevel = zoomLevel + amount;
    if (newZoomLevel < 0.1 || newZoomLevel > 5) return;
    zoomLevel = newZoomLevel;
    applyTransform();
}

function applyTransform() {
    const transformString = `scale(${zoomLevel})`;
    displayCanvas.style.transform = transformString;
    overlayContainer.style.transform = transformString;
    
    const container = canvasContainer;
    container.scrollLeft = (container.scrollWidth - container.clientWidth) / 2;
    container.scrollTop = (container.scrollHeight - container.clientHeight) / 2;
}

function createTranslationOverlay(text, selectionRect) {
    const overlay = document.createElement('div');
    overlay.className = 'translation-overlay';
    const finalX = Math.min(selectionRect.startX, selectionRect.endX);
    const finalY = Math.min(selectionRect.startY, selectionRect.endY);
    const boxWidth = Math.abs(selectionRect.endX - selectionRect.startX);
    const boxHeight = Math.abs(selectionRect.endY - selectionRect.startY);
    overlay.style.left = `${finalX}px`;
    overlay.style.top = `${finalY}px`;
    overlay.style.width = `${boxWidth}px`;
    overlay.style.height = `${boxHeight}px`;
    const opacity = opacitySlider.value;
    const bgColorRgb = getBackgroundColor(finalX, finalY, boxWidth, boxHeight);
    overlay.style.backgroundColor = `rgba(${bgColorRgb.r}, ${bgColorRgb.g}, ${bgColorRgb.b}, ${opacity})`;
    const brightness = Math.round(((bgColorRgb.r * 299) + (bgColorRgb.g * 587) + (bgColorRgb.b * 114)) / 1000);
    overlay.style.color = (brightness > 125) ? 'black' : 'white';
    
    // Menggunakan ukuran font tetap 12px
    overlay.style.fontSize = '12px';
    
    overlay.textContent = text;
    overlay.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        overlay.contentEditable = true;
        overlay.classList.add('editing');
        overlay.focus();
        overlay.addEventListener('blur', () => {
            overlay.contentEditable = false;
            overlay.classList.remove('editing');
        }, { once: true });
    });
    overlayContainer.appendChild(overlay);
}

function getBackgroundColor(x, y, width, height) {
    const margin = 5;
    const samplePoints = [
        { x: x - margin, y: y - margin }, { x: x + width + margin, y: y - margin },
        { x: x - margin, y: y + height + margin }, { x: x + width + margin, y: y + height + margin },
    ];
    let r = 0, g = 0, b = 0, count = 0;
    const tempCtx = document.createElement('canvas').getContext('2d');
    tempCtx.canvas.width = originalImage.width;
    tempCtx.canvas.height = originalImage.height;
    tempCtx.drawImage(originalImage, 0, 0);
    samplePoints.forEach(point => {
        const sx = Math.max(0, Math.min(point.x, originalImage.width - 1));
        const sy = Math.max(0, Math.min(point.y, originalImage.height - 1));
        const pixelData = tempCtx.getImageData(sx, sy, 1, 1).data;
        r += pixelData[0]; g += pixelData[1]; b += pixelData[2]; count++;
    });
    return { r: Math.round(r/count), g: Math.round(g/count), b: Math.round(b/count) };
}

function calculateOptimalFontSize() {
    // Fungsi ini tidak lagi digunakan secara aktif.
    return 12;
}

function clearOverlays() {
    overlayContainer.innerHTML = '';
}

async function translateText(text, sourceLang) {
    if (!text.trim()) return "";
    const appsScriptURL = "https://script.google.com/macros/s/AKfycbwagU5YiZcig16A2PcZdpSYUZoLAP4s8MAvN_SIbWZ0xLLTJQA-lPPWHi4AUnih2wuncA/exec";
    const url = `${appsScriptURL}?text=${encodeURIComponent(text)}&source=${sourceLang}&target=id`;
    try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Status server: ${response.status}`);
        const result = await response.json();
        return result.translatedText || "Gagal menerjemahkan";
    } catch (error) {
        console.error("Kesalahan saat menerjemahkan:", error);
        return "Terjemahan Gagal";
    }
}

function showLoader(show, text = 'Memproses...') {
    loaderText.textContent = text;
    if (show) {
        loader.style.display = 'flex';
    } else {
        loader.style.display = 'none';
    }
}

function isPointInRect(point, rect) {
    const x1 = Math.min(rect.startX, rect.endX);
    const x2 = Math.max(rect.startX, rect.endX);
    const y1 = Math.min(rect.startY, rect.endY);
    const y2 = Math.max(rect.startY, rect.endY);
    return point.x >= x1 && point.x <= x2 && point.y >= y1 && point.y <= y2;
}