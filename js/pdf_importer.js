/**
 * ══════════════════════════════════════════════════════════════════════════════
 * مستورد فواتير PDF الذكي (مبيعات / مشتريات / مرتجعات) + إشعارات تحديد المورد/العميل
 * Smart PDF Invoice Importer (Sales, Purchases, Returns) & Pending Partner Queue
 * ══════════════════════════════════════════════════════════════════════════════
 */

window.PdfImporter = {
    parsedData: null,
    activeModalTab: 'upload', // 'upload' | 'pending'
    _pdfLibPromise: null,

    ensurePdfJsLoaded() {
        const configureWorker = () => {
            if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
                const isHttp = window.location && /^https?:$/i.test(window.location.protocol);
                if (isHttp && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
                    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'js/lib/pdf.worker.min.js';
                }
            }
        };
        if (window.pdfjsLib) {
            configureWorker();
            return Promise.resolve(window.pdfjsLib);
        }
        if (this._pdfLibPromise) return this._pdfLibPromise;

        this._pdfLibPromise = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'js/lib/pdf.min.js';
            s.async = true;
            s.onload = () => {
                configureWorker();
                resolve(window.pdfjsLib);
            };
            s.onerror = () => {
                this._pdfLibPromise = null;
                reject(new Error('تعذر تحميل مكتبة قراءة PDF'));
            };
            (document.head || document.body || document.documentElement).appendChild(s);
        });
        return this._pdfLibPromise;
    },

    async openPdfDoc(arrayBuffer) {
        await this.ensurePdfJsLoaded();
        const isHttp = window.location && /^https?:$/i.test(window.location.protocol);
        if (isHttp && window.pdfjsLib.GlobalWorkerOptions && window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
            try {
                // نسخ البافر فقط للـ worker أو تمرير disableWorker:false مع fallback آمن
                const copy = arrayBuffer.slice(0);
                return await window.pdfjsLib.getDocument({ data: copy, disableWorker: false }).promise;
            } catch (workerErr) {
                console.warn('PDF Worker fallback to main thread:', workerErr);
            }
        }
        return await window.pdfjsLib.getDocument({ data: arrayBuffer, disableWorker: true }).promise;
    },

    async extractAllPageRows(doc, onProgress) {
        const total = doc.numPages || 0;
        const pageRows = new Array(total);
        const batchSize = 6;
        for (let start = 1; start <= total; start += batchSize) {
            const end = Math.min(total, start + batchSize - 1);
            const tasks = [];
            for (let p = start; p <= end; p++) {
                tasks.push(this.getPageRows(doc, p).then(rows => { pageRows[p - 1] = rows; }));
            }
            await Promise.all(tasks);
            if (onProgress) onProgress(end, total);
            await new Promise(r => setTimeout(r, 0));
        }
        return pageRows;
    },

    getPendingList() {
        return (window.DB && window.DB.get('pending_pdf_partners')) || [];
    },

    savePendingList(list) {
        if (window.DB) window.DB.set('pending_pdf_partners', list);
        this.updateBadges();
    },

    updateBadges() {
        const count = this.getPendingList().length;
        document.querySelectorAll('.pdf-pending-badge').forEach(el => {
            el.textContent = count;
            el.style.display = count > 0 ? 'inline-flex' : 'none';
        });
    },

    num(s) {
        if (!s) return 0;
        const clean = String(s).replace(/,/g, '').trim();
        const n = parseFloat(clean);
        return isNaN(n) ? 0 : n;
    },

    esc(s) {
        return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    },

    normalizeName(s) {
        return String(s || '')
            .replace(/^\d+\s*/, '')
            .replace(/[أإآ]/g, 'ا')
            .replace(/ى/g, 'ي')
            .replace(/ة/g, 'ه')
            .replace(/\s+/g, '')
            .replace(/[^a-zA-Z0-9\u0600-\u06FF]/g, '')
            .toLowerCase();
    },

    levenshtein(a, b) {
        const m = a.length, n = b.length;
        if (!m) return n;
        if (!n) return m;
        const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
        for (let i = 0; i <= m; i++) dp[i][0] = i;
        for (let j = 0; j <= n; j++) dp[0][j] = j;
        for (let i = 1; i <= m; i++) {
            for (let j = 1; j <= n; j++) {
                const cost = a[i - 1] === b[j - 1] ? 0 : 1;
                dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
            }
        }
        return dp[m][n];
    },

    prepareNormalizedPartners(partners) {
        return (partners || []).map(p => ({ p, clean: this.normalizeName(p.name) })).filter(x => !!x.clean);
    },

    findBestPartnerMatch(hint, partners, preNormalized = null) {
        const cleanHint = this.normalizeName(hint);
        if (!cleanHint || cleanHint === 'نقدي' || cleanHint === 'كاش' || cleanHint === 'غيرمحدد') return null;

        const list = preNormalized || this.prepareNormalizedPartners(partners);
        let best = null;
        let bestScore = 0;
        for (let i = 0; i < list.length; i++) {
            const { p, clean: cleanP } = list[i];
            if (cleanP === cleanHint) return p; // تطابق تام بعد إزالة المسافات وتوحيد الحروف
            if (cleanHint.length >= 3 && cleanP.length >= 3 && (cleanP.includes(cleanHint) || cleanHint.includes(cleanP))) {
                const score = Math.min(cleanP.length, cleanHint.length) / Math.max(cleanP.length, cleanHint.length);
                if (score >= 0.65 && score > bestScore) { best = p; bestScore = score; }
                continue;
            }
            const dist = this.levenshtein(cleanHint, cleanP);
            const maxLen = Math.max(cleanHint.length, cleanP.length);
            const sim = maxLen > 0 ? 1 - (dist / maxLen) : 0;
            if (sim >= 0.72 && sim > bestScore) {
                best = p;
                bestScore = sim;
            }
        }
        return best;
    },

    async getPageRows(doc, pageNum) {
        const page = await doc.getPage(pageNum);
        try {
            const tc = await page.getTextContent();
            const items = [];
            for (const it of tc.items) {
                const str = it.str.trim();
                if (!str) continue;
                items.push({ x: Math.round(it.transform[4]), y: it.transform[5], str });
            }
            items.sort((a, b) => b.y - a.y);
            const clusters = [];
            for (const it of items) {
                const last = clusters[clusters.length - 1];
                if (last && Math.abs(last.y - it.y) <= 3.5) {
                    last.items.push(it);
                } else {
                    clusters.push({ y: it.y, items: [it] });
                }
            }
            for (let i = 0; i < clusters.length; i++) {
                clusters[i].items.sort((a, b) => a.x - b.x);
            }
            return clusters;
        } finally {
            if (typeof page.cleanup === 'function') page.cleanup();
        }
    },

    async parseSalesOrReturns(arrayBuffer, onProgress) {
        const doc = await this.openPdfDoc(arrayBuffer);
        const invoices = [];
        let current = null;
        let expectNetTotal = false;

        try {
            const allPageRows = await this.extractAllPageRows(doc, onProgress);
            for (let p = 0; p < allPageRows.length; p++) {
                const rows = allPageRows[p];
                for (const r of rows) {
                    const invNoItem = r.items.find(i => i.x >= 490 && i.x <= 565 && /^\d{6,14}$/.test(i.str));
                    const dateItem = r.items.find(i => i.x >= 350 && i.x <= 500 && /^\d{2}\/\d{2}\/\d{4}$/.test(i.str));
                    if (invNoItem && dateItem) {
                        if (current) invoices.push(current);
                        const custParts = r.items.filter(i => i.x < 260).map(i => i.str);
                        const parts = dateItem.str.split('/');
                        current = {
                            invoiceNo: invNoItem.str,
                            date: `${parts[2]}-${parts[1]}-${parts[0]}`,
                            partnerHint: custParts.join(' ').trim() || 'نقدي',
                            items: [],
                            netTotal: 0,
                            netTotalSet: false
                        };
                        expectNetTotal = false;
                        continue;
                    }
                    if (!current) continue;

                    if (r.items.some(i => i.str.includes('القيمة بعد الضريبة'))) {
                        if (!current.netTotalSet) {
                            const sameRowTot = r.items.find(i => i.x < 95 && /^-?[\d,]+\.\d+$/.test(i.str));
                            if (sameRowTot) {
                                current.netTotal = this.num(sameRowTot.str);
                                current.netTotalSet = true;
                            } else {
                                expectNetTotal = true;
                            }
                        }
                        continue;
                    }
                    if (expectNetTotal) {
                        const totItem = r.items.find(i => i.x < 95 && /^-?[\d,]+\.\d+$/.test(i.str));
                        if (totItem && !current.netTotalSet) {
                            current.netTotal = this.num(totItem.str);
                            current.netTotalSet = true;
                        }
                        expectNetTotal = false;
                        continue;
                    }

                    const lineNo = r.items.find(i => i.x >= 545 && /^\d{1,3}$/.test(i.str));
                    const codeItem = r.items.find(i => i.x >= 500 && i.x < 545 && /^\d{3,6}$/.test(i.str));
                    if (lineNo && codeItem) {
                        const qtyItem = r.items.find(i => i.x >= 215 && i.x < 270 && /^-?[\d,]+\.\d+$/.test(i.str));
                        const priceItem = r.items.find(i => i.x >= 155 && i.x < 215 && /^-?[\d,]+\.\d+$/.test(i.str));
                        const totalItem = r.items.find(i => i.x < 100 && /^-?[\d,]+\.\d+$/.test(i.str));
                        const nameParts = r.items.filter(i => i.x >= 315 && i.x < 500).map(i => i.str);
                        current.items.push({
                            code: codeItem.str,
                            name: nameParts.join(' ').trim(),
                            qty: this.num(qtyItem ? qtyItem.str : 0),
                            price: this.num(priceItem ? priceItem.str : 0),
                            total: this.num(totalItem ? totalItem.str : 0)
                        });
                    }
                }
            }
            if (current) invoices.push(current);
            invoices.forEach(inv => {
                if (!inv.netTotalSet && inv.items.length > 0) {
                    inv.netTotal = Math.round(inv.items.reduce((s, it) => s + it.total, 0) * 100) / 100;
                }
            });
            return invoices;
        } finally {
            if (doc && typeof doc.destroy === 'function') await doc.destroy();
        }
    },

    async parsePurchases(arrayBuffer, onProgress) {
        const doc = await this.openPdfDoc(arrayBuffer);
        const invoices = [];
        let current = null;
        let pendingHeader = null;
        let expectNetTotal = false;

        try {
            const allPageRows = await this.extractAllPageRows(doc, onProgress);
            for (let p = 0; p < allPageRows.length; p++) {
                const rows = allPageRows[p];
                for (const r of rows) {
                    const rowText = r.items.map(i => i.str).join(' ');
                    if (/Page \d+ of \d+|تقرير المشتريات تفصيلي|رقم الفاتورة.*رقم المستند/.test(rowText)) continue;

                    const dateItem = r.items.find(i => i.x >= 245 && i.x <= 315 && /^\d{2}\/\d{2}\/\d{4}$/.test(i.str));
                    const supCodeItem = r.items.find(i => i.x >= 190 && i.x < 245 && /^\d{4,6}$/.test(i.str));
                    const invNoItem = r.items.find(i => i.x >= 495 && i.x <= 565 && /^\d{8,12}$/.test(i.str));

                    if (dateItem && supCodeItem && invNoItem) {
                        if (current) invoices.push(current);
                        const supParts = r.items.filter(i => i.x < 190).map(i => i.str);
                        const parts = dateItem.str.split('/');
                        current = {
                            invoiceNo: invNoItem.str,
                            date: `${parts[2]}-${parts[1]}-${parts[0]}`,
                            supplierCode: supCodeItem.str,
                            partnerHint: supParts.join(' ').trim(),
                            items: [],
                            netTotal: 0,
                            netTotalSet: false
                        };
                        pendingHeader = null;
                        expectNetTotal = false;
                        continue;
                    }

                    if (dateItem && supCodeItem) {
                        const supParts = r.items.filter(i => i.x < 190).map(i => i.str);
                        const parts = dateItem.str.split('/');
                        pendingHeader = {
                            date: `${parts[2]}-${parts[1]}-${parts[0]}`,
                            supplierCode: supCodeItem.str,
                            partnerHint: supParts.join(' ').trim()
                        };
                        continue;
                    }

                    if (invNoItem && pendingHeader) {
                        if (current) invoices.push(current);
                        current = {
                            invoiceNo: invNoItem.str,
                            date: pendingHeader.date,
                            supplierCode: pendingHeader.supplierCode,
                            partnerHint: pendingHeader.partnerHint,
                            items: [],
                            netTotal: 0,
                            netTotalSet: false
                        };
                        pendingHeader = null;
                        expectNetTotal = false;
                        continue;
                    }
                    if (!current) continue;

                    if (r.items.some(i => i.str.includes('الصافي بعد الضريبة'))) {
                        if (!current.netTotalSet) {
                            const sameRowTot = r.items.find(i => i.x < 95 && /^-?[\d,]+\.\d+$/.test(i.str));
                            if (sameRowTot) {
                                current.netTotal = this.num(sameRowTot.str);
                                current.netTotalSet = true;
                            } else {
                                expectNetTotal = true;
                            }
                        }
                        continue;
                    }
                    if (expectNetTotal) {
                        const totItem = r.items.find(i => i.x < 95 && /^-?[\d,]+\.\d+$/.test(i.str));
                        if (totItem && !current.netTotalSet) {
                            current.netTotal = this.num(totItem.str);
                            current.netTotalSet = true;
                            expectNetTotal = false;
                        }
                        continue;
                    }

                    const lineNo = r.items.find(i => i.x >= 540 && /^\d{1,3}$/.test(i.str));
                    const codeItem = r.items.find(i => i.x >= 498 && i.x < 540 && /^\d{3,6}$/.test(i.str));
                    if (lineNo && codeItem) {
                        const qtyItem = r.items.find(i => i.x >= 210 && i.x < 275 && /^-?[\d,]+\.\d+$/.test(i.str));
                        const priceItem = r.items.find(i => i.x >= 145 && i.x < 210 && /^-?[\d,]+\.\d+$/.test(i.str));
                        const totalItem = r.items.find(i => i.x < 95 && /^-?[\d,]+\.\d+$/.test(i.str));
                        const nameParts = r.items.filter(i => i.x >= 310 && i.x < 498).map(i => i.str);
                        current.items.push({
                            code: codeItem.str,
                            name: nameParts.join(' ').trim(),
                            qty: this.num(qtyItem ? qtyItem.str : 0),
                            price: this.num(priceItem ? priceItem.str : 0),
                            total: this.num(totalItem ? totalItem.str : 0)
                        });
                    }
                }
            }
            if (current) invoices.push(current);
            invoices.forEach(inv => {
                if (!inv.netTotalSet && inv.items.length > 0) {
                    inv.netTotal = Math.round(inv.items.reduce((s, it) => s + it.total, 0) * 100) / 100;
                }
            });
            return invoices;
        } finally {
            if (doc && typeof doc.destroy === 'function') await doc.destroy();
        }
    },

    openModal(defaultTab = 'upload') {
        this.activeModalTab = defaultTab;
        this.parsedData = null;
        this.ensurePdfJsLoaded().catch(() => {});
        let overlay = document.getElementById('pdfImporterModal');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'pdfImporterModal';
            overlay.className = 'modal-overlay';
            document.body.appendChild(overlay);
        }
        this.renderModal();
        overlay.classList.add('show');
    },

    closeModal() {
        const overlay = document.getElementById('pdfImporterModal');
        if (overlay) overlay.classList.remove('show');
    },

    renderModal() {
        const overlay = document.getElementById('pdfImporterModal');
        if (!overlay) return;

        // الحفاظ على اختيارات المستخدم الحالية عند إعادة رسم المودال بعد قراءة الملف
        const prevBranch = document.getElementById('pdfImpBranch')?.value;
        const prevType = document.getElementById('pdfImpType')?.value;
        const prevPayMode = document.querySelector('input[name="pdfPayMode"]:checked')?.value;
        const prevCashAmt = document.getElementById('pdfCashAmount')?.value;

        const activeStore = window.DB && window.DB.getActiveStore ? window.DB.getActiveStore() : 'cheri';
        const defaultBranch = prevBranch || ((activeStore === 'almahaba' || activeStore === 'cheri') ? activeStore : 'cheri');
        const pending = this.getPendingList();

        overlay.innerHTML = `
            <div class="modal" style="max-width: 780px; width: 96%;">
                <div class="modal-header">
                    <h3>📄 استيراد فواتير PDF اليومية (مبيعات / مشتريات / مرتجعات)</h3>
                    <button class="modal-close" onclick="PdfImporter.closeModal()">&times;</button>
                </div>
                <div class="modal-body">
                    <div style="display:flex;gap:8px;margin-bottom:16px;border-bottom:1px solid var(--border-color);padding-bottom:10px;">
                        <button class="btn btn-sm ${this.activeModalTab === 'upload' ? 'btn-primary' : 'btn-secondary'}" onclick="PdfImporter.switchTab('upload')">📤 رفع وقراءة ملف PDF</button>
                        <button class="btn btn-sm ${this.activeModalTab === 'pending' ? 'btn-primary' : 'btn-secondary'}" onclick="PdfImporter.switchTab('pending')">
                            🚨 فواتير واقفة — مطلوب حلها (${pending.length})
                        </button>
                    </div>

                    ${this.activeModalTab === 'upload' ? this.buildUploadTabHtml(defaultBranch, prevType, prevPayMode, prevCashAmt) : this.buildPendingTabHtml(pending)}
                </div>
                <div class="modal-footer">
                    ${this.activeModalTab === 'upload' && this.parsedData && this.parsedData.newInvoices.length > 0 ? `<button class="btn btn-primary" onclick="PdfImporter.commitImport()">✅ تأكيد واستيراد الفواتير (${this.parsedData.newInvoices.length})</button>` : ''}
                    <button class="btn btn-secondary" onclick="PdfImporter.closeModal()">إغلاق</button>
                </div>
            </div>
        `;
    },

    switchTab(tab) {
        this.activeModalTab = tab;
        this.renderModal();
    },

    buildUploadTabHtml(defaultBranch, selectedType = 'sales', selectedPayMode = 'cash', cashAmtVal = '') {
        const previewHtml = this.parsedData ? this.buildPreviewHtml() : '';
        const t = selectedType || 'sales';
        const pm = selectedPayMode || 'cash';
        return `
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:14px;">
                <div>
                    <label style="display:block;margin-bottom:4px;font-weight:600;">📍 المحل / الفرع</label>
                    <select id="pdfImpBranch" class="input-field" onchange="PdfImporter.parsedData=null;">
                        <option value="cheri" ${defaultBranch === 'cheri' ? 'selected' : ''}>🍒 بيت الشيري</option>
                        <option value="almahaba" ${defaultBranch === 'almahaba' ? 'selected' : ''}>🏪 شركة المحبة</option>
                    </select>
                </div>
                <div>
                    <label style="display:block;margin-bottom:4px;font-weight:600;">📑 نوع الفواتير في الـ PDF</label>
                    <select id="pdfImpType" class="input-field" onchange="PdfImporter.onTypeChange()">
                        <option value="sales" ${t === 'sales' ? 'selected' : ''}>📈 مبيعات اليوم (تخصم من المخزن + تدخل الخزنة)</option>
                        <option value="purchases" ${t === 'purchases' ? 'selected' : ''}>📦 مشتريات (تزود المخزن + تنبيه لتحديد المورد)</option>
                        <option value="returns" ${t === 'returns' ? 'selected' : ''}>↩️ مرتجعات مبيعات (ترد للمخزن + تخصم من الخزنة)</option>
                    </select>
                </div>
            </div>

            <div id="pdfPayMethodWrap" style="display:${t === 'sales' ? 'block' : 'none'};background:var(--bg-hover,rgba(255,255,255,0.04));padding:12px;border-radius:10px;border:1px solid var(--border-color);margin-bottom:14px;">
                <label style="display:block;margin-bottom:6px;font-weight:600;">💳 طريقة تحصيل المبيعات في هذا الملف:</label>
                <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;">
                    <label><input type="radio" name="pdfPayMode" value="cash" ${pm === 'cash' ? 'checked' : ''} onchange="PdfImporter.toggleSplitInput()"> 💵 الكل نقدي (كاش)</label>
                    <label><input type="radio" name="pdfPayMode" value="visa" ${pm === 'visa' ? 'checked' : ''} onchange="PdfImporter.toggleSplitInput()"> 💳 الكل فيزا / محفظة</label>
                    <label><input type="radio" name="pdfPayMode" value="split" ${pm === 'split' ? 'checked' : ''} onchange="PdfImporter.toggleSplitInput()"> ⚖️ تقسيم (نقدي + فيزا)</label>
                </div>
                <div id="pdfSplitWrap" style="display:${pm === 'split' ? 'flex' : 'none'};margin-top:10px;gap:10px;align-items:center;">
                    <span>المبلغ النقدي (كاش):</span>
                    <input type="number" step="0.01" id="pdfCashAmount" class="input-field" style="max-width:150px;" placeholder="مثال: 5000" value="${this.esc(cashAmtVal)}">
                    <span style="font-size:0.82rem;color:var(--text-muted);">(والباقي يتحسب أوتوماتيك فيزا)</span>
                </div>
            </div>

            <div style="border:2px dashed var(--border-color);border-radius:12px;padding:18px;text-align:center;margin-bottom:14px;">
                <input type="file" id="pdfFileInput" accept=".pdf" onchange="PdfImporter.handleFile(this)" style="max-width:100%;">
                <div style="font-size:0.82rem;color:var(--text-muted);margin-top:6px;">اختر ملف PDF المبيعات أو المشتريات لقراءته فوراً قبل الحفظ</div>
            </div>

            <div id="pdfPreviewArea">${previewHtml}</div>
        `;
    },

    onTypeChange() {
        const type = document.getElementById('pdfImpType')?.value;
        const wrap = document.getElementById('pdfPayMethodWrap');
        if (wrap) wrap.style.display = (type === 'sales') ? 'block' : 'none';
        this.parsedData = null;
        const prev = document.getElementById('pdfPreviewArea');
        if (prev) prev.innerHTML = '';
    },

    toggleSplitInput() {
        const mode = document.querySelector('input[name="pdfPayMode"]:checked')?.value;
        const split = document.getElementById('pdfSplitWrap');
        if (split) split.style.display = mode === 'split' ? 'flex' : 'none';
    },

    async handleFile(input) {
        const file = input.files && input.files[0];
        if (!file) return;
        const prev = document.getElementById('pdfPreviewArea');
        if (prev) prev.innerHTML = '⏳ جاري تجهيز قارئ الـ PDF السريع...';

        const branch = document.getElementById('pdfImpBranch').value;
        const type = document.getElementById('pdfImpType').value;
        const startTime = performance.now();

        try {
            await this.ensurePdfJsLoaded();
            if (!window.pdfjsLib) {
                if (prev) prev.innerHTML = '<div style="color:#ef4444;">مكتبة PDF.js غير محملة!</div>';
                return;
            }
            const buf = await file.arrayBuffer();
            const onProg = (p, tot) => {
                if (!prev) return;
                const pct = tot > 0 ? Math.min(100, Math.round((p / tot) * 100)) : 0;
                const sec = ((performance.now() - startTime) / 1000).toFixed(1);
                prev.innerHTML = `
                    <div style="padding:10px;background:rgba(59,130,246,0.08);border:1px solid rgba(59,130,246,0.3);border-radius:10px;">
                        <div style="display:flex;justify-content:space-between;font-size:0.88rem;margin-bottom:6px;">
                            <span>⚡ جاري قراءة صفحة <b>${p}</b> من <b>${tot}</b>...</span>
                            <span><b>${pct}%</b> (${sec} ث)</span>
                        </div>
                        <div style="height:8px;background:rgba(148,163,184,0.25);border-radius:999px;overflow:hidden;">
                            <div style="height:100%;width:${pct}%;background:linear-gradient(90deg,#3b82f6,#10b981);transition:width 0.12s;"></div>
                        </div>
                    </div>
                `;
            };
            const invoices = (type === 'purchases')
                ? await this.parsePurchases(buf, onProg)
                : await this.parseSalesOrReturns(buf, onProg);

            // فحص الفواتير المكررة من 4 مصادر (الخزنة + الموردين + المعلقة + السجل الدائم للمستورد)
            const existingTxs = window.DB.getTreasuryTxs ? window.DB.getTreasuryTxs() : [];
            const existingSupTxs = window.DB.getSupplierTxs ? window.DB.getSupplierTxs() : [];
            const pendingList = this.getPendingList();
            const importedMap = (window.DB && window.DB.get('imported_pdf_invoices')) || {};
            const existingIds = new Set([
                ...existingTxs.map(t => String(t.id)),
                ...existingSupTxs.map(t => String(t.id)),
                ...pendingList.map(p => `${p.branch}_${p.kind === 'purchase_supplier' ? 'pur' : 'sale'}_${p.invoiceNo}`)
            ]);

            const prefix = type === 'purchases' ? `${branch}_pur_` : (type === 'returns' ? `${branch}_ret_` : `${branch}_sale_`);
            const legacyPrefix = branch === 'cheri' ? (type === 'purchases' ? 'cheri_pur_' : (type === 'returns' ? 'cheri_ret_' : 'cheri_sale_')) : null;

            const newInvoices = [];
            let skipped = 0;
            for (const inv of invoices) {
                const id1 = prefix + inv.invoiceNo;
                const id2 = legacyPrefix ? legacyPrefix + inv.invoiceNo : '';
                const isDup = existingIds.has(id1)
                    || existingIds.has(id1 + '_c')
                    || existingIds.has(id1 + '_v')
                    || !!importedMap[id1]
                    || (id2 && (existingIds.has(id2) || !!importedMap[id2]));
                if (isDup) {
                    skipped++;
                } else {
                    newInvoices.push(inv);
                }
            }

            const totalAmount = newInvoices.reduce((s, x) => s + (x.netTotal || 0), 0);
            const totalItems = newInvoices.reduce((s, x) => s + x.items.length, 0);
            const elapsedSec = ((performance.now() - startTime) / 1000).toFixed(2);

            this.parsedData = { branch, type, newInvoices, skipped, totalAmount, totalItems, fileName: file.name, elapsedSec };
            this.renderModal();
        } catch (err) {
            console.error('PDF Parse Error:', err);
            if (prev) prev.innerHTML = `<div style="color:#ef4444;">❌ خطأ في قراءة الملف: ${this.esc(err.message)}</div>`;
        }
    },

    buildPreviewHtml() {
        const d = this.parsedData;
        if (!d) return '';
        const typeLabel = d.type === 'purchases' ? 'مشتريات' : (d.type === 'returns' ? 'مرتجعات' : 'مبيعات');
        const branchLabel = d.branch === 'cheri' ? 'بيت الشيري' : 'شركة المحبة';
        const dates = d.newInvoices.map(x => x.date).filter(Boolean).sort();
        const dateRange = dates.length > 0 ? (dates[0] === dates[dates.length - 1] ? dates[0] : `${dates[0]} ← ${dates[dates.length - 1]}`) : '-';

        if (d.newInvoices.length === 0) {
            const reason = d.skipped > 0
                ? `تم قراءة ${d.skipped} فاتورة من الملف، لكن جميعها مستوردة مسبقاً في ${branchLabel}!`
                : `لم يتم العثور على فواتير داخل هذا الملف — تأكد أنك اخترت "نوع الفواتير" الصحيح (${typeLabel}).`;
            return `<div style="background:rgba(245,158,11,0.12);border:1px solid #f59e0b;border-radius:10px;padding:12px;color:#f59e0b;font-weight:600;">⚠️ ${reason}</div>`;
        }

        return `
            <div style="background:rgba(16,185,129,0.08);border:1px solid #10b981;border-radius:10px;padding:12px;">
                <div style="font-weight:700;margin-bottom:6px;">✅ تم تحليل الملف: ${this.esc(d.fileName)}</div>
                <div style="display:flex;gap:16px;flex-wrap:wrap;font-size:0.9rem;">
                    <span>📍 الفرع: <b>${branchLabel}</b></span>
                    <span>📑 النوع: <b>${typeLabel}</b></span>
                    <span>📅 التاريخ: <b>${dateRange}</b></span>
                    <span>🧾 فواتير جديدة: <b>${d.newInvoices.length}</b></span>
                    <span>📦 أصناف: <b>${d.totalItems}</b></span>
                    <span>💰 الإجمالي: <b>${d.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })} ج.م</b></span>
                    ${d.skipped > 0 ? `<span style="color:#f59e0b;">⏭️ تم تجاهل ${d.skipped} فاتورة مستوردة مسبقاً</span>` : ''}
                </div>
                ${d.type === 'purchases' && d.newInvoices.length > 0 ? `<div style="margin-top:8px;font-size:0.85rem;color:#f59e0b;">🔔 ملاحظة: سيتم تزويد المخزن بالكميات فوراً، وربط المورد تلقائياً لأقرب اسم.</div>` : ''}
            </div>
        `;
    },

    commitImport() {
        const d = this.parsedData;
        if (!d || d.newInvoices.length === 0) {
            if (window.showToast) window.showToast('لا توجد فواتير جديدة للاستيراد', 'info');
            return;
        }

        const pending = this.getPendingList();
        const txs = window.DB.get('treasury_txs') || [];
        let addedPending = 0;

        const partners = window.DB.getSuppliers ? window.DB.getSuppliers() : [];
        const preNormalizedPartners = this.prepareNormalizedPartners(partners);
        const supTxsList = window.DB.get('supplier_txs') || [];
        let autoMatchedCount = 0;

        // تتبع العناصر الجديدة/المعدلة فقط لمزامنة سحابية مجمعة بالخلفية بدون تجميد الواجهة
        const addedTrTxs = [];
        const addedSupTxs = [];
        const touchedInvMap = new Map();

        // تحديث المخزن في الذاكرة دفعة واحدة (أسرع 100x من الحفظ مع كل صنف)
        const invList = window.DB.get('inventory') || [];
        const invMap = {};
        invList.forEach((item, idx) => {
            invMap[`${item.branch || 'almahaba'}_${item.code}`] = idx;
        });
        const updateStockMem = (code, branch, qtyDelta, revDelta, fallbackItem) => {
            const key = `${branch}_${code}`;
            const idx = invMap[key];
            if (idx !== undefined) {
                const it = invList[idx];
                it.qty = Math.round(((parseFloat(it.qty) || 0) + qtyDelta) * 100) / 100;
                if (qtyDelta < 0) {
                    it.soldQty = Math.round(((parseFloat(it.soldQty) || 0) + Math.abs(qtyDelta)) * 100) / 100;
                    it.soldRevenue = Math.round(((parseFloat(it.soldRevenue) || 0) + revDelta) * 100) / 100;
                }
                if (fallbackItem && fallbackItem.costPrice > 0) it.costPrice = fallbackItem.costPrice;
                touchedInvMap.set(it.id, it);
            } else if (fallbackItem) {
                invMap[key] = invList.length;
                const newItem = {
                    id: `inv_${branch}_${code}`,
                    code: String(code),
                    name: fallbackItem.name || '',
                    branch,
                    qty: Math.round(qtyDelta * 100) / 100,
                    costPrice: fallbackItem.costPrice || 0,
                    sellPrice: fallbackItem.sellPrice || 0,
                    soldQty: qtyDelta < 0 ? Math.abs(qtyDelta) : 0,
                    soldRevenue: qtyDelta < 0 ? revDelta : 0
                };
                invList.push(newItem);
                touchedInvMap.set(newItem.id, newItem);
            }
        };

        try {
        if (d.type === 'sales') {
            const payMode = document.querySelector('input[name="pdfPayMode"]:checked')?.value || 'cash';
            const cashTarget = parseFloat(document.getElementById('pdfCashAmount')?.value || 0);
            let remainingCash = payMode === 'split' ? cashTarget : (payMode === 'cash' ? d.totalAmount : 0);

            for (const inv of d.newInvoices) {
                for (const it of inv.items) {
                    updateStockMem(it.code, d.branch, -Math.abs(it.qty), it.total, { name: it.name, sellPrice: it.price });
                }

                // 2. إضافة في الخزنة (حسب الدفع نقدي / فيزا / تقسيم)
                if (payMode === 'split') {
                    const cashPart = Math.min(inv.netTotal, Math.max(0, remainingCash));
                    const visaPart = Math.round((inv.netTotal - cashPart) * 100) / 100;
                    remainingCash = Math.round((remainingCash - cashPart) * 100) / 100;
                    if (cashPart > 0) {
                        const trObj = {
                            id: `${d.branch}_sale_${inv.invoiceNo}_c`,
                            date: inv.date, type: 'sales', category: 'مبيعات', paymentMethod: 'cash',
                            amount: cashPart, cash: cashPart, branch: d.branch, isSale: true,
                            notes: `فاتورة مبيعات #${inv.invoiceNo} (نقدي)`
                        };
                        txs.push(trObj);
                        addedTrTxs.push(trObj);
                    }
                    if (visaPart > 0) {
                        const trObj = {
                            id: `${d.branch}_sale_${inv.invoiceNo}_v`,
                            date: inv.date, type: 'sales', category: 'مبيعات', paymentMethod: 'visa',
                            amount: visaPart, visa: visaPart, branch: d.branch, isSale: true,
                            notes: `فاتورة مبيعات #${inv.invoiceNo} (فيزا)`
                        };
                        txs.push(trObj);
                        addedTrTxs.push(trObj);
                    }
                } else {
                    const trObj = {
                        id: `${d.branch}_sale_${inv.invoiceNo}`,
                        date: inv.date, type: 'sales', category: 'مبيعات', paymentMethod: payMode,
                        amount: inv.netTotal, cash: payMode === 'cash' ? inv.netTotal : 0, visa: payMode === 'visa' ? inv.netTotal : 0, branch: d.branch, isSale: true,
                        notes: `فاتورة مبيعات #${inv.invoiceNo}${inv.partnerHint !== 'نقدي' ? ' - ' + inv.partnerHint : ''}`
                    };
                    txs.push(trObj);
                    addedTrTxs.push(trObj);
                }

                // فواتير المبيعات اليومية تدخل الخزنة والمخزن مباشرة بدون إيقاف المستخدم
                // (التنبيهات مخصصة لفواتير المشتريات لتحديد المورد فقط)
            }
            window.DB.set('treasury_txs', txs);
        } else if (d.type === 'returns') {
            for (const inv of d.newInvoices) {
                for (const it of inv.items) {
                    updateStockMem(it.code, d.branch, Math.abs(it.qty), -Math.abs(it.total), null);
                }
                const trObj = {
                    id: `${d.branch}_ret_${inv.invoiceNo}`,
                    date: inv.date, type: 'sales_return', category: 'مرتجعات', paymentMethod: 'cash',
                    amount: inv.netTotal, cash: inv.netTotal, branch: d.branch, isReturn: true,
                    notes: `مرتجع مبيعات #${inv.invoiceNo}`
                };
                txs.push(trObj);
                addedTrTxs.push(trObj);
                const retMatch = this.findBestPartnerMatch(inv.partnerHint, partners, preNormalizedPartners);
                if (retMatch) {
                    const supObj = {
                        id: `${d.branch}_sret_${inv.invoiceNo}`,
                        supplierId: retMatch.id,
                        date: inv.date,
                        type: 'return',
                        amount: inv.netTotal,
                        branch: d.branch,
                        notes: `مرتجع لمورد #${inv.invoiceNo} (${inv.partnerHint})`
                    };
                    supTxsList.push(supObj);
                    addedSupTxs.push(supObj);
                    autoMatchedCount++;
                }
            }
            window.DB.set('treasury_txs', txs);
            if (autoMatchedCount > 0) window.DB.set('supplier_txs', supTxsList);
        } else if (d.type === 'purchases') {
            for (const inv of d.newInvoices) {
                for (const it of inv.items) {
                    updateStockMem(it.code, d.branch, Math.abs(it.qty), 0, { name: it.name, costPrice: it.price || 0, sellPrice: it.price || 0 });
                }
                if (/المحبة|المحبه/.test(inv.partnerHint || '') && d.branch === 'almahaba') continue;

                const bestMatch = this.findBestPartnerMatch(inv.partnerHint, partners, preNormalizedPartners);
                if (bestMatch) {
                    const supObj = {
                        id: `${d.branch}_pur_${inv.invoiceNo}`,
                        supplierId: bestMatch.id,
                        date: inv.date,
                        type: 'purchase',
                        amount: inv.netTotal,
                        branch: d.branch,
                        notes: `فاتورة مشتريات #${inv.invoiceNo} (مطابقة تلقائية: ${inv.partnerHint})`
                    };
                    supTxsList.push(supObj);
                    addedSupTxs.push(supObj);
                    autoMatchedCount++;
                } else {
                    pending.push({
                        id: `pend_pur_${d.branch}_${inv.invoiceNo}`,
                        kind: 'purchase_supplier',
                        branch: d.branch,
                        invoiceNo: inv.invoiceNo,
                        date: inv.date,
                        amount: inv.netTotal,
                        partnerHint: inv.partnerHint || 'غير محدد'
                    });
                    addedPending++;
                }
            }
            if (autoMatchedCount > 0) window.DB.set('supplier_txs', supTxsList);
        }
        // حفظ المخزن مرة واحدة بعد تحديث كل الأصناف
        window.DB.set('inventory', invList);
        this.savePendingList(pending);

        // حفظ أرقام الفواتير في السجل الدائم لمنع التكرار عند رفع شيت الشهر كله لاحقاً
        const importedMap = (window.DB && window.DB.get('imported_pdf_invoices')) || {};
        const keyPrefix = d.type === 'purchases' ? `${d.branch}_pur_` : (d.type === 'returns' ? `${d.branch}_ret_` : `${d.branch}_sale_`);
        d.newInvoices.forEach(inv => {
            importedMap[keyPrefix + inv.invoiceNo] = inv.date || true;
        });
        if (window.DB) window.DB.set('imported_pdf_invoices', importedMap);

        // مزامنة مجمعة في الخلفية للسحابة بدون إبطاء الواجهة
        if (window.DB && window.DB._upsertRowsBatch) {
            const bgTasks = [];
            if (addedTrTxs.length > 0) bgTasks.push(window.DB._upsertRowsBatch('treasury_txs', addedTrTxs));
            if (addedSupTxs.length > 0) bgTasks.push(window.DB._upsertRowsBatch('supplier_txs', addedSupTxs));
            if (touchedInvMap.size > 0) bgTasks.push(window.DB._upsertRowsBatch('inventory', Array.from(touchedInvMap.values())));
            if (bgTasks.length > 0) Promise.all(bgTasks).catch(e => console.warn('BG PDF cloud sync warn:', e));
        }

        this.parsedData = null;

        if (window.showToast) {
            const msg = addedPending > 0
                ? `✅ تم استيراد ${d.newInvoices.length} فاتورة! 🔔 يوجد ${addedPending} فاتورة تحتاج تحديد المورد/العميل`
                : `✅ تم استيراد ${d.newInvoices.length} فاتورة وتحديث المخزن والخزنة بنجاح`;
            window.showToast(msg, 'success');
        }

        if (addedPending > 0) this.activeModalTab = 'pending';
        this.renderModal();
        if (window.Inventory && document.getElementById('page-inventory')?.classList.contains('active')) window.Inventory.render();
        if (window.Treasury && document.getElementById('page-treasury')?.classList.contains('active')) window.Treasury.render();
        } catch (err) {
            console.error('Commit Import Error:', err);
            alert('حدث خطأ أثناء حفظ الفواتير: ' + (err.message || err));
        }
    },

    buildPendingTabHtml(pending) {
        if (pending.length === 0) {
            return `<div style="text-align:center;padding:30px;color:var(--text-muted);">🎉 لا توجد أي فواتير معلقة — كل الموردين والعملاء محددين!</div>`;
        }
        const partners = window.DB.getSuppliers ? window.DB.getSuppliers() : [];

        const rows = pending.map(p => {
            const brName = p.branch === 'cheri' ? '🍒 بيت الشيري' : '🏪 المحبة';
            const kindLabel = p.kind === 'purchase_supplier' ? '📦 مشتريات (مطلوب مورد)' : '📈 مبيعات (مطلوب عميل)';
            // اقتراح ذكي لأقرب مورد بنفس الاسم
            const matched = partners.find(s => s.name && p.partnerHint && s.name.trim() === p.partnerHint.trim());
            const options = partners.map(s => `<option value="${this.esc(s.id)}" ${matched && String(matched.id) === String(s.id) ? 'selected' : ''}>${this.esc(s.name)}</option>`).join('');

            return `
                <tr>
                    <td><code>${this.esc(p.invoiceNo)}</code><br><small>${brName}</small></td>
                    <td>${this.esc(p.date)}</td>
                    <td>${kindLabel}<br><small style="color:var(--text-muted)">الاسم بالـPDF: <b>${this.esc(p.partnerHint)}</b></small></td>
                    <td><b>${Number(p.amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}</b></td>
                    <td>
                        <select id="sel_${this.esc(p.id)}" class="input-field" style="min-width:160px;">
                            <option value="">-- اختر المورد/العميل --</option>
                            ${options}
                        </select>
                    </td>
                    <td style="white-space:nowrap;">
                        <button class="btn btn-sm btn-primary" onclick="PdfImporter.assignPartner('${this.esc(p.id)}')">✅ ربط</button>
                        <button class="btn btn-sm btn-secondary" onclick="PdfImporter.dismissPending('${this.esc(p.id)}')" title="تجاهل">✖</button>
                    </td>
                </tr>
            `;
        }).join('');

        return `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:10px;flex-wrap:wrap;">
                <span style="font-size:0.88rem;color:#f59e0b;">🔔 هذه الفواتير تم تحديث المخزن بها وتحتاج تحديد المورد لربطها بكشف الحساب:</span>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button class="btn btn-sm btn-success" onclick="PdfImporter.acceptAllAsCash()">💵 اعتبار الكل نقدي وتصفية القائمة</button>
                    <button class="btn btn-sm btn-secondary" onclick="PdfImporter.clearAllPending()">🗑️ مسح الكل</button>
                </div>
            </div>
            <div style="overflow-x:auto;">
                <table class="data-table" style="width:100%;border-collapse:collapse;">
                    <thead>
                        <tr>
                            <th>الفاتورة</th>
                            <th>التاريخ</th>
                            <th>النوع والاسم بالملف</th>
                            <th>المبلغ</th>
                            <th>تحديد الحساب</th>
                            <th>إجراء</th>
                        </tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
        `;
    },

    assignPartner(pendId) {
        const pending = this.getPendingList();
        const item = pending.find(p => p.id === pendId);
        if (!item) return;

        const sel = document.getElementById('sel_' + pendId);
        const partnerId = sel ? sel.value : '';
        if (!partnerId) {
            if (window.showToast) window.showToast('اختر المورد أو العميل أولاً', 'error');
            return;
        }

        const txType = item.kind === 'purchase_supplier' ? 'purchase' : 'sales_to_supplier';
        const descPrefix = item.kind === 'purchase_supplier' ? 'فاتورة مشتريات' : 'فاتورة مبيعات آجل/عميل';

        const supTxs = window.DB.get('supplier_txs') || [];
        supTxs.push({
            id: `${item.branch}_${item.kind === 'purchase_supplier' ? 'pur' : 'sc'}_${item.invoiceNo}`,
            supplierId: /^\d+$/.test(partnerId) ? parseInt(partnerId, 10) : partnerId,
            date: item.date,
            type: txType,
            amount: item.amount,
            branch: item.branch,
            description: `${descPrefix} #${item.invoiceNo}`
        });
        window.DB.set('supplier_txs', supTxs);

        this.savePendingList(pending.filter(p => p.id !== pendId));
        if (window.showToast) window.showToast('✅ تم ربط الفاتورة بحساب المورد/العميل بنجاح', 'success');
        this.renderModal();
    },

    dismissPending(pendId) {
        this.savePendingList(this.getPendingList().filter(p => p.id !== pendId));
        this.renderModal();
    },

    clearAllPending() {
        this.savePendingList([]);
        if (window.showToast) window.showToast('تم مسح التنبيهات المعلقة', 'info');
        this.renderModal();
    },

    acceptAllAsCash() {
        this.savePendingList([]);
        if (window.showToast) window.showToast('✅ تم اعتبار الفواتير المعلقة نقدي وتصفية القائمة بنجاح', 'success');
        this.activeModalTab = 'upload';
        this.renderModal();
    }
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        if (window.PdfImporter) {
            // إزالة أي تنبيهات مبيعات قديمة (sale_customer) تلقائياً لأنها دخلت الخزنة كعميل نقدي
            const pend = window.PdfImporter.getPendingList();
            const cleaned = pend.filter(p => p.kind !== 'sale_customer');
            if (cleaned.length !== pend.length) window.PdfImporter.savePendingList(cleaned);
            else window.PdfImporter.updateBadges();
        }
    }, 300);
});
