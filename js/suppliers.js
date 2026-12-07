/**
 * ============================================================
 *  الموردين والعملاء - Suppliers & Customers Module
 *  شركة المحبة لقطع الغيار & بيت الشيري
 * ============================================================
 *  - إدارة الحسابات المشتركة (موردين / عملاء / تجار)
 *  - حسابات مستقلة ومفصلة لكل فرع (محل المحبة / بيت الشيري)
 *  - كشف حساب موحد يوضح رصيد كل محل وصافي الحساب العام المجمع
 * ============================================================
 */

window.Suppliers = (function () {
    'use strict';

    let currentSupplierId = null;
    let currentBranchFilter = 'all'; // 'all', 'almahaba', 'cheri' (داخل كشف الحساب)
    let currentListBranchFilter = 'all'; // 'all', 'almahaba', 'cheri' (في قائمة الموردين والعملاء)
    let currentListMonthFilter = 'all'; // 'all' أو 'YYYY-MM' (فلتر مشتريات الشهر)
    let currentDetailMonthFilter = 'all'; // 'all' أو 'YYYY-MM' (فلتر الشهر داخل كشف الحساب)
    let currentDetailTypeFilter = 'all'; // 'all', 'purchase', 'payment', 'return', 'sales_to_supplier'
    let currentPartnerTypeFilter = 'all'; // 'all', 'supplier', 'customer', 'both', 'creditor', 'debtor'
    let currentListTab = 'partners'; // 'partners' | 'mahaba_vs_cheri' | 'sales_to_sup'
    function isPdfTx(tx) { return !!(tx && (tx.source === 'pdf' || String(tx.id || '').startsWith('almahaba_') || String(tx.id || '').startsWith('cheri_'))); }
    function isManualMahabaTx(tx) { return !!tx && !isPdfTx(tx) && (tx.branch || 'almahaba') === 'almahaba'; }

    function normalizeId(val) {
        if (val === null || val === undefined || val === '') return null;
        return /^\d+$/.test(String(val)) ? parseInt(val, 10) : String(val);
    }

    function normalizeArabicName(name) {
        return String(name || '')
            .trim()
            .replace(/\s+/g, ' ')
            .replace(/[أإآ]/g, 'ا')
            .replace(/ى/g, 'ي')
            .replace(/ة/g, 'ه')
            .toLowerCase();
    }

    function getPartnerBranches(sup, allTxs) {
        const supTxs = allTxs.filter(t => String(t.supplierId) === String(sup.id));
        const hasCheriTx = supTxs.some(t => t.branch === 'cheri');
        const hasAlmahabaTx = supTxs.some(t => (t.branch || 'almahaba') === 'almahaba');
        const initAlm = sup.initialBalanceAlmahaba !== undefined ? parseFloat(sup.initialBalanceAlmahaba || 0) : parseFloat(sup.initialBalance || 0);
        const initCheri = parseFloat(sup.initialBalanceCheri || 0);

        const isCheri = sup.branch === 'cheri' || sup.branch === 'both' || hasCheriTx || initCheri !== 0;
        const isAlmahaba = sup.branch === 'almahaba' || sup.branch === 'both' || hasAlmahabaTx || initAlm !== 0 || (!sup.branch && !hasCheriTx);
        return { isAlmahaba, isCheri };
    }

    function findDuplicateGroups(suppliers) {
        const groups = {};
        suppliers.forEach(s => {
            const key = normalizeArabicName(s.name);
            if (!key) return;
            if (!groups[key]) groups[key] = [];
            groups[key].push(s);
        });
        return Object.values(groups).filter(g => g.length > 1);
    }

    function init() {
        render();
    }

    function render() {
        const container = document.getElementById('page-suppliers');
        if (!container) return;

        if (currentSupplierId) {
            renderSupplierDetails(container);
        } else {
            renderSuppliersList(container);
        }
    }

    /* ═══════════════════════════════════════════════════════════════════════
       1. قائمة الموردين والعملاء
       ═══════════════════════════════════════════════════════════════════════ */
    function renderMahabaVsCheriPanel(suppliers, txs) {
        const supNameMap = Object.create(null);
        suppliers.forEach(s => { supNameMap[String(s.id)] = s.name; });
        const supName = (id) => supNameMap[String(id)] || String(id || '-');
        const fmt = (v) => window.formatCurrency(v || 0);
        const typeAr = { purchase: 'مشتريات', payment: 'سداد', sales_to_supplier: 'مبيعات للمورد', return: 'مرتجع لمورد' };
        const normTp = (t) => String(t.type || '').toLowerCase();
        const isPur = (t) => ['purchase', 'debit', 'فاتورة شراء'].includes(normTp(t));
        const isPay = (t) => ['payment', 'credit', 'سداد'].includes(normTp(t));
        const isRet = (t) => ['return', 'مرتجع'].includes(normTp(t));
        const isSts = (t) => normTp(t) === 'sales_to_supplier';

        const mahabaAll = txs.filter(t => (t.branch || 'almahaba') === 'almahaba');
        const cheriAll = txs.filter(t => t.branch === 'cheri');
        const mahabaManual = mahabaAll.filter(t => isManualMahabaTx(t));

        const sumFn = (arr, pred) => arr.filter(pred).reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);

        const mInit = suppliers.reduce((s, sup) => s + (sup.initialBalanceAlmahaba !== undefined ? parseFloat(sup.initialBalanceAlmahaba || 0) : parseFloat(sup.initialBalance || 0)), 0);
        const mPur = sumFn(mahabaAll, isPur);
        const mPay = sumFn(mahabaAll, isPay);
        const mRet = sumFn(mahabaAll, isRet);
        const mSts = sumFn(mahabaAll, isSts);
        const mNet = mInit + mPur - mPay - mRet - mSts;

        const cInit = suppliers.reduce((s, sup) => s + parseFloat(sup.initialBalanceCheri || 0), 0);
        const cPur = sumFn(cheriAll, isPur);
        const cPay = sumFn(cheriAll, isPay);
        const cRet = sumFn(cheriAll, isRet);
        const cSts = sumFn(cheriAll, isSts);
        const cNet = cInit + cPur - cPay - cRet - cSts;

        const buildMiniRows = (arr, limit = 100) => [...arr]
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
            .slice(0, limit)
            .map(t => `
                <tr>
                    <td>${t.date || '-'}</td>
                    <td><strong>${supName(t.supplierId)}</strong></td>
                    <td>${typeAr[t.type] || t.type} ${isPdfTx(t) ? '<small style="opacity:0.7;">(PDF)</small>' : '<small style="color:#6d28d9;font-weight:bold;">(يدوي)</small>'}</td>
                    <td>${t.invoiceNo || '-'}</td>
                    <td style="font-weight:bold;">${fmt(t.amount)}</td>
                </tr>
            `).join('');

        return `
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(420px, 1fr)); gap:16px; margin-bottom:18px;">
                <!-- خانة المحبة الكاملة: مشتريات ناقص السدادات والمرتجعات والمبيعات -->
                <div class="glass-card" style="padding:16px; border-radius:12px; border-top:4px solid #0d9488; background:var(--card-bg,#fff);">
                    <h3 style="margin:0 0 10px; color:#0d9488;">🏪 حساب موردي محل المحبة (PDF + سداداتك ومرتجعاتك)</h3>
                    <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:8px; margin-bottom:12px; font-size:0.85rem;">
                        <div style="background:rgba(239,68,68,0.08);padding:8px;border-radius:8px;">
                            <div>📦 إجمالي المشتريات (${mahabaAll.filter(isPur).length})</div>
                            <strong style="color:#dc2626;">+ ${fmt(mPur)}</strong>
                        </div>
                        <div style="background:rgba(16,185,129,0.08);padding:8px;border-radius:8px;">
                            <div>💵 يخصم السدادات (${mahabaAll.filter(isPay).length})</div>
                            <strong style="color:#059669;">- ${fmt(mPay)}</strong>
                        </div>
                        <div style="background:rgba(59,130,246,0.08);padding:8px;border-radius:8px;">
                            <div>📤 يخصم المبيعات والمرتجعات (${mahabaAll.filter(t=>isSts(t)||isRet(t)).length})</div>
                            <strong style="color:#2563eb;">- ${fmt(mRet + mSts)}</strong>
                        </div>
                        <div style="background:rgba(13,148,136,0.12);padding:8px;border-radius:8px;border:1px solid #0d9488;">
                            <div>⚖️ الصافي المتبقي في المحبة</div>
                            <strong style="color:${mNet > 0 ? '#dc2626' : '#059669'};font-size:0.95rem;">${fmt(mNet)}</strong>
                        </div>
                    </div>
                    <div class="table-responsive" style="max-height:340px; overflow-y:auto;">
                        <table class="table" style="font-size:0.82rem;">
                            <thead><tr><th>التاريخ</th><th>المورد</th><th>النوع</th><th>الفاتورة</th><th>المبلغ</th></tr></thead>
                            <tbody>${buildMiniRows(mahabaAll) || '<tr><td colspan="5" style="text-align:center;">لا توجد حركات للمحبة</td></tr>'}</tbody>
                        </table>
                    </div>
                </div>

                <!-- خانة بيت الشيري جنبها -->
                <div class="glass-card" style="padding:16px; border-radius:12px; border-top:4px solid #e11d48; background:var(--card-bg,#fff);">
                    <h3 style="margin:0 0 10px; color:#e11d48;">🍒 حساب موردي بيت الشيري (مشتريات − سداد − مبيعات)</h3>
                    <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:8px; margin-bottom:12px; font-size:0.85rem;">
                        <div style="background:rgba(239,68,68,0.08);padding:8px;border-radius:8px;">
                            <div>📦 إجمالي المشتريات (${cheriAll.filter(isPur).length})</div>
                            <strong style="color:#dc2626;">+ ${fmt(cPur)}</strong>
                        </div>
                        <div style="background:rgba(16,185,129,0.08);padding:8px;border-radius:8px;">
                            <div>💵 يخصم السدادات (${cheriAll.filter(isPay).length})</div>
                            <strong style="color:#059669;">- ${fmt(cPay)}</strong>
                        </div>
                        <div style="background:rgba(59,130,246,0.08);padding:8px;border-radius:8px;">
                            <div>📤 يخصم المبيعات والمرتجعات (${cheriAll.filter(t=>isSts(t)||isRet(t)).length})</div>
                            <strong style="color:#2563eb;">- ${fmt(cRet + cSts)}</strong>
                        </div>
                        <div style="background:rgba(225,29,72,0.10);padding:8px;border-radius:8px;border:1px solid #e11d48;">
                            <div>⚖️ الصافي المتبقي في الشيري</div>
                            <strong style="color:${cNet > 0 ? '#dc2626' : '#059669'};font-size:0.95rem;">${fmt(cNet)}</strong>
                        </div>
                    </div>
                    <div class="table-responsive" style="max-height:340px; overflow-y:auto;">
                        <table class="table" style="font-size:0.82rem;">
                            <thead><tr><th>التاريخ</th><th>المورد</th><th>النوع</th><th>الفاتورة</th><th>المبلغ</th></tr></thead>
                            <tbody>${buildMiniRows(cheriAll) || '<tr><td colspan="5" style="text-align:center;">لا توجد حركات للشيري</td></tr>'}</tbody>
                        </table>
                    </div>
                </div>
            </div>

            <!-- خانة الحركات اليدوية للمحبة لوحدها على جنب -->
            <div class="glass-card" style="padding:18px; border-radius:12px; border-top:4px solid #7c3aed; background:var(--card-bg,#fff); margin-bottom:20px;">
                <h3 style="margin:0 0 8px; color:#6d28d9;">✍️ سجل مدخلاتك اليدوية في محل المحبة فقط (مخصومة من المشتريات ومحفوظة على جنب كما هي)</h3>
                <p style="margin:0 0 12px; font-size:0.85rem; color:var(--text-muted);">
                    كل السدادات والمشتريات والمرتجعات والمبيعات التي أدخلتها بنفسك لمحل المحبة — تتخصم فعلياً في رصيد كل مورد وموجودة هنا في جدول مستقل للمراجعة.
                </p>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px,1fr)); gap:10px; margin-bottom:14px; font-size:0.88rem;">
                    <div style="background:rgba(16,185,129,0.08);padding:10px;border-radius:8px;">
                        <div>💵 إجمالي سداداتك اليدوية (${mahabaManual.filter(isPay).length})</div>
                        <strong style="color:#059669;">${fmt(sumFn(mahabaManual, isPay))}</strong>
                    </div>
                    <div style="background:rgba(239,68,68,0.08);padding:10px;border-radius:8px;">
                        <div>📦 مشتريات يدوية (${mahabaManual.filter(isPur).length})</div>
                        <strong style="color:#dc2626;">${fmt(sumFn(mahabaManual, isPur))}</strong>
                    </div>
                    <div style="background:rgba(245,158,11,0.08);padding:10px;border-radius:8px;">
                        <div>↩️ مرتجعات ومبيعات يدوية (${mahabaManual.filter(t=>isRet(t)||isSts(t)).length})</div>
                        <strong style="color:#d97706;">${fmt(sumFn(mahabaManual, t => isRet(t) || isSts(t)))}</strong>
                    </div>
                </div>
                <div class="table-responsive" style="max-height:360px; overflow-y:auto;">
                    <table class="table" style="font-size:0.85rem;">
                        <thead><tr><th>التاريخ</th><th>المورد</th><th>النوع</th><th>رقم الفاتورة</th><th>المبلغ</th><th>طريقة الدفع</th><th>ملاحظات</th></tr></thead>
                        <tbody>
                            ${[...mahabaManual].sort((a,b)=>(b.date||'').localeCompare(a.date||'')).map(t => `
                                <tr>
                                    <td>${t.date || '-'}</td>
                                    <td><strong>${supName(t.supplierId)}</strong></td>
                                    <td>${typeAr[t.type] || t.type}</td>
                                    <td>${t.invoiceNo || '-'}</td>
                                    <td style="font-weight:bold;">${fmt(t.amount)}</td>
                                    <td>${t.paymentMethod || 'cash'}</td>
                                    <td><small>${t.notes || '-'}</small></td>
                                </tr>
                            `).join('') || '<tr><td colspan="7" style="text-align:center; padding:16px; color:var(--text-muted);">لا توجد حركات يدوية مسجلة في هذا المتصفح (لو انت على جهاز تاني أو حساب سحابي، تأكد من ربط أسماء الموردين من كشف الحساب لو فيه اسم مكتوب بصيغة مختلفة)</td></tr>'}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    function renderSalesToSuppliersPanel(suppliers, txs) {
        const supNameMap = Object.create(null);
        suppliers.forEach(s => { supNameMap[String(s.id)] = s.name; });
        const supName = (id) => supNameMap[String(id)] || String(id || '-');
        const fmt = (v) => window.formatCurrency(v || 0);
        const mahabaSts = txs.filter(t => t.type === 'sales_to_supplier' && (t.branch || 'almahaba') === 'almahaba');
        const cheriSts = txs.filter(t => t.type === 'sales_to_supplier' && t.branch === 'cheri');
        const sumArr = (arr) => arr.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);

        const renderTable = (arr) => [...arr].sort((a,b)=>(b.date||'').localeCompare(a.date||'')).map(t => `
            <tr>
                <td>${t.date || '-'}</td>
                <td><strong>${supName(t.supplierId)}</strong></td>
                <td>${t.invoiceNo || '-'}</td>
                <td style="font-weight:bold; color:#2563eb;">${fmt(t.amount)}</td>
                <td><small>${t.notes || '-'}</small></td>
            </tr>
        `).join('') || '<tr><td colspan="5" style="text-align:center;">لا توجد فواتير مبيعات مسجلة</td></tr>';

        return `
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(420px, 1fr)); gap:16px; margin-bottom:20px;">
                <div class="glass-card" style="padding:16px; border-radius:12px; border-top:4px solid #0d9488; background:var(--card-bg,#fff);">
                    <h3 style="margin:0 0 10px; color:#0d9488;">🏪 مبيعات للموردين — محل المحبة (${mahabaSts.length} فاتورة = ${fmt(sumArr(mahabaSts))})</h3>
                    <div class="table-responsive" style="max-height:420px; overflow-y:auto;">
                        <table class="table" style="font-size:0.85rem;">
                            <thead><tr><th>التاريخ</th><th>المورد</th><th>رقم الفاتورة</th><th>المبلغ</th><th>البيان</th></tr></thead>
                            <tbody>${renderTable(mahabaSts)}</tbody>
                        </table>
                    </div>
                </div>
                <div class="glass-card" style="padding:16px; border-radius:12px; border-top:4px solid #e11d48; background:var(--card-bg,#fff);">
                    <h3 style="margin:0 0 10px; color:#e11d48;">🍒 مبيعات للموردين — بيت الشيري (${cheriSts.length} فاتورة = ${fmt(sumArr(cheriSts))})</h3>
                    <div class="table-responsive" style="max-height:420px; overflow-y:auto;">
                        <table class="table" style="font-size:0.85rem;">
                            <thead><tr><th>التاريخ</th><th>المورد</th><th>رقم الفاتورة</th><th>المبلغ</th><th>البيان</th></tr></thead>
                            <tbody>${renderTable(cheriSts)}</tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;
    }

    function renderSuppliersList(container) {
        const suppliers = window.DB.getSuppliers();
        const txs = window.DB.getSupplierTxs();

        // احتساب أرصدة كل طرف تفصيلياً وتجميع الحركات في O(N) دفعة واحدة
        const partnerBalances = window.DB.getAllPartnerBalances ? window.DB.getAllPartnerBalances() : {};
        if (!window.DB.getAllPartnerBalances) {
            suppliers.forEach(s => {
                partnerBalances[s.id] = window.DB.getPartnerBalances(s.id);
            });
        }
        const txsBySup = Object.create(null);
        for (let i = 0; i < txs.length; i++) {
            const t = txs[i];
            const k = String(t.supplierId);
            if (!txsBySup[k]) txsBySup[k] = [];
            txsBySup[k].push(t);
        }

        const activeStore = window.DB.getActiveStore();
        const dupGroups = findDuplicateGroups(suppliers);

        container.innerHTML = `
            <div class="suppliers-page">
                <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 15px; margin-bottom: 20px;">
                    <div>
                        <h2><i class="fas fa-handshake"></i> الموردين والعملاء</h2>
                        <span style="font-size: 0.85rem; color: var(--text-muted);">
                            إدارة حسابات الشركاء عبر فرعي (محل المحبة & بيت الشيري)
                        </span>
                    </div>
                    <div style="display: flex; gap: 10px; flex-wrap: wrap; flex: 1; justify-content: flex-end;">
                        <input type="text" id="supSearch" placeholder="بحث بالاسم أو الهاتف..." class="input-field" style="max-width: 250px; width: 100%;">
                        ${dupGroups.length > 0 ? `
                        <button class="btn btn-warning" id="mergeDuplicatesBtn" style="background: #f59e0b; color: #fff; font-weight: bold;">
                            <i class="fas fa-compress-arrows-alt"></i> دمج الأسماء المتطابقة (${dupGroups.length})
                        </button>` : ''}
                        <button class="btn btn-secondary" id="printAllSuppliersBtn">
                            <i class="fas fa-print"></i> كشف أرصدة جميع الشركاء
                        </button>
                        <button class="btn btn-primary" id="addSupplierBtn" style="background: linear-gradient(135deg, #0d9488, #059669);">
                            <i class="fas fa-user-plus"></i> إضافة مورد / عميل جديد
                        </button>
                    </div>
                </div>

                <!-- تبويبات العرض الرئيسية: الشركاء / فصل المحبة عن بيت الشيري واليدوي / مبيعات الموردين -->
                <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px;">
                    <button class="btn ${currentListTab === 'partners' ? 'btn-primary' : 'btn-secondary'} sup-main-tab" data-tab="partners" style="font-weight:bold;">
                        📇 قائمة الموردين والعملاء (${suppliers.length})
                    </button>
                    <button class="btn ${currentListTab === 'mahaba_vs_cheri' ? 'btn-primary' : 'btn-secondary'} sup-main-tab" data-tab="mahaba_vs_cheri" style="font-weight:bold;">
                        📊 مقارنة: المحبة (PDF) 🆚 بيت الشيري + اليدوي
                    </button>
                    <button class="btn ${currentListTab === 'sales_to_sup' ? 'btn-primary' : 'btn-secondary'} sup-main-tab" data-tab="sales_to_sup" style="font-weight:bold;">
                        📤 مبيعات معموله للموردين (${txs.filter(t => t.type === 'sales_to_supplier').length})
                    </button>
                </div>

                ${currentListTab === 'mahaba_vs_cheri' ? renderMahabaVsCheriPanel(suppliers, txs) : ''}
                ${currentListTab === 'sales_to_sup' ? renderSalesToSuppliersPanel(suppliers, txs) : ''}

                <div style="display:${currentListTab === 'partners' ? 'block' : 'none'};">
                <!-- شريط فلترة المحل والشهر -->
                <div class="filter-bar" style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 10px; background: var(--bg-hover, #f8fafc); padding: 10px; border-radius: 10px; border: 1px solid var(--border-color, #e2e8f0);">
                    <span style="font-size: 0.85rem; font-weight: bold; color: var(--text-muted); margin-left: 6px;">📍 تصفية حسب المحل:</span>
                    <button class="btn btn-sm ${currentListBranchFilter === 'all' ? 'btn-primary' : 'btn-secondary'} filter-list-branch-btn" data-branch="all">🌐 كل المحلات (${suppliers.length})</button>
                    <button class="btn btn-sm ${currentListBranchFilter === 'almahaba' ? 'btn-primary' : 'btn-secondary'} filter-list-branch-btn" data-branch="almahaba">🏪 محل المحبة فقط</button>
                    <button class="btn btn-sm ${currentListBranchFilter === 'cheri' ? 'btn-primary' : 'btn-secondary'} filter-list-branch-btn" data-branch="cheri">🍒 بيت الشيري فقط</button>
                    <div style="margin-right:auto; display:flex; align-items:center; gap:6px;">
                        <span style="font-size: 0.85rem; font-weight: bold; color: var(--text-muted);">📅 مشتريات شهر:</span>
                        <select id="supListMonthFilter" class="input-field" style="padding:4px 10px; min-width:140px;">
                            <option value="all" ${currentListMonthFilter === 'all' ? 'selected' : ''}>🌐 كل الشهور</option>
                            ${[...new Set(txs.map(t => (t.date || '').slice(0, 7)).filter(Boolean))].sort().reverse().map(m =>
                                `<option value="${m}" ${currentListMonthFilter === m ? 'selected' : ''}>${m}</option>`
                            ).join('')}
                        </select>
                    </div>
                </div>

                <!-- شريط فلترة الشركاء -->
                <div class="filter-bar" style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 20px; background: var(--bg-hover, #f8fafc); padding: 10px; border-radius: 10px; border: 1px solid var(--border-color, #e2e8f0);">
                    <button class="btn btn-sm ${currentPartnerTypeFilter === 'all' ? 'btn-primary' : 'btn-secondary'} filter-partner-btn" data-filter="all">🌐 الكل (${suppliers.length})</button>
                    <button class="btn btn-sm ${currentPartnerTypeFilter === 'creditor' ? 'btn-danger' : 'btn-secondary'} filter-partner-btn" data-filter="creditor">🔴 له فلوس علينا (دائن)</button>
                    <button class="btn btn-sm ${currentPartnerTypeFilter === 'debtor' ? 'btn-success' : 'btn-secondary'} filter-partner-btn" data-filter="debtor">🟢 عليه فلوس لنا (مدين)</button>
                    <button class="btn btn-sm ${currentPartnerTypeFilter === 'supplier' ? 'btn-info' : 'btn-secondary'} filter-partner-btn" data-filter="supplier">🚚 موردين</button>
                    <button class="btn btn-sm ${currentPartnerTypeFilter === 'customer' ? 'btn-info' : 'btn-secondary'} filter-partner-btn" data-filter="customer">👥 عملاء</button>
                    <button class="btn btn-sm ${currentPartnerTypeFilter === 'both' ? 'btn-info' : 'btn-secondary'} filter-partner-btn" data-filter="both">🔄 تجار مشترك (مورد وعميل)</button>
                </div>

                <!-- شبكة بطاقات الموردين والعملاء -->
                <div class="suppliers-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 15px;">
                    ${suppliers.map(sup => {
                        const bal = partnerBalances[String(sup.id)] || partnerBalances[sup.id] || { almahaba: 0, cheri: 0, total: 0 };
                        const supOwnTxs = txsBySup[String(sup.id)] || [];
                        const br = getPartnerBranches(sup, supOwnTxs);
                        const branchBadge = (br.isAlmahaba && br.isCheri) ? '🏪🍒 المحلين' : (br.isCheri ? '🍒 بيت الشيري' : '🏪 المحبة');
                        const monthSet = new Set();
                        let monthPurAmt = 0;
                        for (let i = 0; i < supOwnTxs.length; i++) {
                            const t = supOwnTxs[i];
                            if (t.type === 'purchase') {
                                const m = (t.date || '').slice(0, 7);
                                if (m) monthSet.add(m);
                                if (currentListMonthFilter !== 'all' && m === currentListMonthFilter) {
                                    monthPurAmt += (parseFloat(t.amount) || 0);
                                }
                            }
                        }
                        const supMonths = Array.from(monthSet);
                        const typeTag = sup.partnerType === 'customer' ? 'عميل' : (sup.partnerType === 'supplier' ? 'مورد' : 'مورد وعميل');
                        const typeBadgeColor = sup.partnerType === 'customer' ? '#3b82f6' : (sup.partnerType === 'supplier' ? '#fd7e14' : '#8b5cf6');

                        return `
                        <div class="employee-card glass-card partner-card" data-partner-id="${sup.id}" data-partner-type="${sup.partnerType || 'both'}" data-total-bal="${bal.total}" data-has-almahaba="${br.isAlmahaba ? 1 : 0}" data-has-cheri="${br.isCheri ? 1 : 0}" data-pur-months="${supMonths.join(',')}" style="padding: 16px; border-radius: 12px; border: 1px solid var(--border-color, #cbd5e1); background: var(--card-bg, #fff); transition: transform 0.2s;">
                            ${currentListMonthFilter !== 'all' && monthPurAmt > 0 ? `<div style="background:rgba(14,165,233,0.12);color:#0ea5e9;padding:4px 8px;border-radius:6px;font-size:0.8rem;font-weight:bold;margin-bottom:8px;">📅 مشتريات ${currentListMonthFilter}: ${window.formatCurrency(monthPurAmt)}</div>` : ''}
                            <div class="emp-header" style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px;">
                                <div style="display: flex; gap: 10px; align-items: center;">
                                    <div class="emp-avatar" style="width: 44px; height: 44px; border-radius: 50%; background: linear-gradient(135deg, #0d9488, #3b82f6); color: #fff; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: 1.2rem;">
                                        ${sup.name.charAt(0)}
                                    </div>
                                    <div>
                                        <h3 style="margin: 0; font-size: 1.1rem; color: var(--text-color, #0f172a);">${sup.name}</h3>
                                        <span style="font-size: 0.8rem; color: var(--text-muted, #64748b);">${sup.phone || 'بدون رقم هاتف'} • ${branchBadge}</span>
                                    </div>
                                </div>
                                <span class="badge" style="background: ${typeBadgeColor}; color: #fff; font-size: 0.75rem; padding: 2px 8px; border-radius: 6px;">
                                    ${typeTag}
                                </span>
                            </div>

                            <!-- تفصيل الأرصدة عبر المحلين -->
                            <div style="background: var(--bg-hover, #f8fafc); border: 1px solid var(--border-color, #e2e8f0); border-radius: 8px; padding: 10px; margin-bottom: 12px; font-size: 0.85rem;">
                                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                                    <span>🏪 محل المحبة:</span>
                                    <strong class="${bal.almahaba > 0 ? 'text-danger' : (bal.almahaba < 0 ? 'text-success' : '')}">
                                        ${window.formatCurrency(Math.abs(bal.almahaba))}
                                        <small style="font-size: 0.7rem;">${bal.almahaba > 0 ? '(له)' : (bal.almahaba < 0 ? '(عليه)' : '(خالص)')}</small>
                                    </strong>
                                </div>
                                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; padding-top: 4px; border-top: 1px dashed var(--border-color, #cbd5e1);">
                                    <span>🍒 بيت الشيري:</span>
                                    <strong class="${bal.cheri > 0 ? 'text-danger' : (bal.cheri < 0 ? 'text-success' : '')}">
                                        ${window.formatCurrency(Math.abs(bal.cheri))}
                                        <small style="font-size: 0.7rem;">${bal.cheri > 0 ? '(له)' : (bal.cheri < 0 ? '(عليه)' : '(خالص)')}</small>
                                    </strong>
                                </div>
                                <div style="display: flex; justify-content: space-between; align-items: center; padding-top: 6px; border-top: 2px solid var(--border-color, #cbd5e1); font-weight: bold;">
                                    <span>⚖️ صافي الحساب العام:</span>
                                    <span class="${bal.total > 0 ? 'text-danger' : (bal.total < 0 ? 'text-success' : '')}" style="font-size: 0.95rem;">
                                        ${window.formatCurrency(Math.abs(bal.total))}
                                        <small style="font-size: 0.7rem;">${bal.total > 0 ? '(إجمالي له)' : (bal.total < 0 ? '(إجمالي عليه)' : '(خالص)')}</small>
                                    </span>
                                </div>
                            </div>

                            <div class="emp-actions" style="display: flex; gap: 8px;">
                                <button class="btn btn-primary btn-sm view-supplier" data-id="${sup.id}" style="flex: 1; padding: 6px 10px;">
                                    <i class="fas fa-file-invoice"></i> كشف الحساب
                                </button>
                                <button class="btn btn-warning btn-sm edit-supplier" data-id="${sup.id}" style="padding: 6px 12px;" title="تعديل البيانات">
                                    <i class="fas fa-edit"></i>
                                </button>
                            </div>
                        </div>
                        `;
                    }).join('')}
                    ${suppliers.length === 0 ? '<p style="grid-column: 1/-1; text-align:center; padding: 30px;">لا يوجد موردين أو عملاء مسجلين حتى الآن</p>' : ''}
                </div>
            </div>

                </div>

            <!-- Modal إضافة / تعديل مورد وعميل -->
            <div id="supplierModal" class="modal-overlay hidden">
                <div class="modal-content glass-card" style="max-width: 480px; width: 95%; padding: 20px; border-radius: 12px;">
                    <div class="modal-header" style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--border-color); padding-bottom: 10px; margin-bottom: 15px;">
                        <h3 id="supplierModalTitle" style="margin:0;"><i class="fas fa-user-edit"></i> إضافة شريك جديد</h3>
                        <button class="modal-close" id="supplierModalClose" style="background:none; border:none; font-size:1.4rem; cursor:pointer;">✕</button>
                    </div>
                    <div class="modal-body">
                        <form id="supplierForm">
                            <input type="hidden" id="supId">
                            <div class="form-group" style="margin-bottom: 12px;">
                                <label style="font-weight: bold; margin-bottom: 4px; display: block;">اسم المورد / العميل *</label>
                                <input type="text" id="supName" class="input-field" required style="width: 100%; padding: 8px;">
                            </div>
                            <div class="form-group" style="margin-bottom: 12px;">
                                <label style="font-weight: bold; margin-bottom: 4px; display: block;">رقم الهاتف</label>
                                <input type="tel" id="supPhone" class="input-field" style="width: 100%; padding: 8px;">
                            </div>
                            <div class="form-group" style="margin-bottom: 12px;">
                                <label style="font-weight: bold; margin-bottom: 4px; display: block;">طبيعة التعامل</label>
                                <select id="supType" class="input-field" style="width: 100%; padding: 8px;">
                                    <option value="both">🔄 تاجر مشترك (مورد وعميل - بيع وشراء)</option>
                                    <option value="supplier">🚚 مورد بضاعة فقط</option>
                                    <option value="customer">👥 عميل مشتري فقط</option>
                                </select>
                            </div>
                            
                            <!-- الرصيد الافتتاحي لكل محل -->
                            <div style="background: var(--bg-hover, #f8fafc); padding: 10px; border-radius: 8px; border: 1px solid var(--border-color, #e2e8f0); margin-bottom: 15px;">
                                <span style="font-size: 0.85rem; font-weight: bold; display: block; margin-bottom: 8px;">
                                    📌 الأرصدة الافتتاحية السابقة (موجب = له علينا / سالب = عليه لنا):
                                </span>
                                <div style="display: flex; gap: 10px;">
                                    <div style="flex: 1;">
                                        <label style="font-size: 0.8rem;">رصيد محل المحبة</label>
                                        <input type="number" id="supInitialAlmahaba" class="input-field" value="0" step="10" style="width: 100%; padding: 6px;">
                                    </div>
                                    <div style="flex: 1;">
                                        <label style="font-size: 0.8rem;">رصيد بيت الشيري</label>
                                        <input type="number" id="supInitialCheri" class="input-field" value="0" step="10" style="width: 100%; padding: 6px;">
                                    </div>
                                </div>
                            </div>

                            <button type="submit" class="btn btn-success w-100" style="padding: 10px; font-weight: bold;">حفظ البيانات</button>
                        </form>
                    </div>
                </div>
            </div>
        `;

        attachSuppliersListEvents(suppliers);
    }

    function attachSuppliersListEvents(suppliers) {
        document.querySelectorAll('.sup-main-tab').forEach(btn => {
            btn.addEventListener('click', () => {
                currentListTab = btn.dataset.tab;
                render();
            });
        });

        // البحث بالاسم
        const supSearch = document.getElementById('supSearch');
        if (supSearch) {
            supSearch.addEventListener('input', (e) => {
                applyFilters();
            });
        }

        const listMonthSel = document.getElementById('supListMonthFilter');
        if (listMonthSel) {
            listMonthSel.addEventListener('change', (e) => {
                currentListMonthFilter = e.target.value;
                render();
            });
        }

        // أزرار فلترة المحل
        document.querySelectorAll('.filter-list-branch-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.filter-list-branch-btn').forEach(b => {
                    b.classList.remove('btn-primary');
                    b.classList.add('btn-secondary');
                });
                btn.classList.remove('btn-secondary');
                btn.classList.add('btn-primary');
                currentListBranchFilter = btn.dataset.branch;
                applyFilters();
            });
        });

        // زرار دمج الأسماء المتطابقة دفعة واحدة
        const mergeDupBtn = document.getElementById('mergeDuplicatesBtn');
        if (mergeDupBtn) {
            mergeDupBtn.addEventListener('click', () => {
                const pairsText = dupGroups.map(g => `• ${g[0].name} (${g.length} حسابات)`).join('\n');
                if (confirm(`تم العثور على أسماء متطابقة:\n${pairsText}\n\nهل تريد دمج كل حسابات المحلين المتشابهة في حساب واحد ونقل كل المعاملات؟`)) {
                    let mergedCount = 0;
                    dupGroups.forEach(group => {
                        // نفضّل الحساب غير المبدوء بـ cheri_sup_ كحساب رئيسي (أو الأول)
                        const sorted = [...group].sort((a, b) => {
                            const aCh = String(a.id).startsWith('cheri_sup_') ? 1 : 0;
                            const bCh = String(b.id).startsWith('cheri_sup_') ? 1 : 0;
                            return aCh - bCh;
                        });
                        const target = sorted[0];
                        for (let i = 1; i < sorted.length; i++) {
                            if (window.DB.mergeSuppliers(target.id, sorted[i].id)) mergedCount++;
                        }
                    });
                    window.showToast(`تم دمج ${mergedCount} حساب مكرر بنجاح في حسابات موحدة عبر المحلين`, 'success');
                    render();
                }
            });
        }

        // أزرار الفلترة
        document.querySelectorAll('.filter-partner-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                document.querySelectorAll('.filter-partner-btn').forEach(b => {
                    b.classList.remove('btn-primary', 'btn-danger', 'btn-success', 'btn-info');
                    b.classList.add('btn-secondary');
                });
                btn.classList.remove('btn-secondary');
                btn.classList.add('btn-primary');
                currentPartnerTypeFilter = btn.dataset.filter;
                applyFilters();
            });
        });

        function applyFilters() {
            const term = (supSearch?.value || '').toLowerCase();
            document.querySelectorAll('.suppliers-grid .partner-card').forEach(card => {
                const name = card.querySelector('h3').textContent.toLowerCase();
                const type = card.dataset.partnerType;
                const bal = parseFloat(card.dataset.totalBal || 0);
                const hasAlmahaba = card.dataset.hasAlmahaba === '1';
                const hasCheri = card.dataset.hasCheri === '1';

                let matchesSearch = name.includes(term);
                let matchesBranch = true;
                if (currentListBranchFilter === 'almahaba') matchesBranch = hasAlmahaba;
                else if (currentListBranchFilter === 'cheri') matchesBranch = hasCheri;

                let matchesFilter = true;
                if (currentPartnerTypeFilter === 'creditor') matchesFilter = bal > 0;
                else if (currentPartnerTypeFilter === 'debtor') matchesFilter = bal < 0;
                else if (currentPartnerTypeFilter === 'supplier') matchesFilter = (type === 'supplier' || type === 'both');
                else if (currentPartnerTypeFilter === 'customer') matchesFilter = (type === 'customer' || type === 'both');
                else if (currentPartnerTypeFilter === 'both') matchesFilter = type === 'both';

                let matchesMonth = true;
                if (currentListMonthFilter !== 'all') {
                    const pMonths = (card.dataset.purMonths || '').split(',').filter(Boolean);
                    matchesMonth = pMonths.includes(currentListMonthFilter);
                }
                card.style.display = (matchesSearch && matchesBranch && matchesFilter && matchesMonth) ? 'block' : 'none';
            });
        }

        applyFilters();

        const printAllBtn = document.getElementById('printAllSuppliersBtn');
        if (printAllBtn) {
            printAllBtn.addEventListener('click', printAllSuppliersStatement);
        }

        document.getElementById('addSupplierBtn').addEventListener('click', () => {
            document.getElementById('supplierForm').reset();
            document.getElementById('supId').value = '';
            document.getElementById('supInitialAlmahaba').value = '0';
            document.getElementById('supInitialCheri').value = '0';
            document.getElementById('supplierModalTitle').innerHTML = '<i class="fas fa-user-plus"></i> إضافة مورد / عميل جديد';
            document.getElementById('supplierModal').classList.add('show');
        });

        document.getElementById('supplierModalClose').addEventListener('click', () => {
            document.getElementById('supplierModal').classList.remove('show');
        });

        document.getElementById('supplierForm').addEventListener('submit', (e) => {
            e.preventDefault();
            const rawId = document.getElementById('supId').value;
            const id = normalizeId(rawId);
            const initAlmahaba = parseFloat(document.getElementById('supInitialAlmahaba').value) || 0;
            const initCheri = parseFloat(document.getElementById('supInitialCheri').value) || 0;
            const newName = document.getElementById('supName').value.trim();

            const supplier = {
                id: id,
                name: newName,
                phone: document.getElementById('supPhone').value.trim(),
                partnerType: document.getElementById('supType').value,
                initialBalanceAlmahaba: initAlmahaba,
                initialBalanceCheri: initCheri,
                initialBalance: initAlmahaba + initCheri // backward compatibility
            };
            const savedId = window.DB.saveSupplier(supplier);

            // اكتشاف تطابق الاسم تلقائياً مع شريك آخر ودمج الحسابين
            const allSups = window.DB.getSuppliers();
            const normNew = normalizeArabicName(newName);
            const dup = allSups.find(s => String(s.id) !== String(savedId) && normalizeArabicName(s.name) === normNew);
            if (dup) {
                if (confirm(`تم العثور على حساب آخر بنفس الاسم "${dup.name}"!\nهل تريد دمج الحسابين معاً في حساب واحد ونقل كل فواتير المحلين عليه وحذف المكرر؟`)) {
                    // ندمج الحساب اللي من بيت الشيري جوه الحساب الأساسي للمحبة (أو الموجود مسبقاً)
                    const keepDup = !String(dup.id).startsWith('cheri_sup_') || String(savedId).startsWith('cheri_sup_');
                    if (keepDup) window.DB.mergeSuppliers(dup.id, savedId);
                    else window.DB.mergeSuppliers(savedId, dup.id);
                    window.showToast(`✅ تم دمج حساب "${newName}" عبر المحلين بنجاح!`, 'success');
                    document.getElementById('supplierModal').classList.remove('show');
                    render();
                    return;
                }
            }

            window.showToast('تم حفظ بيانات المورد / العميل بنجاح', 'success');
            document.getElementById('supplierModal').classList.remove('show');
            render();
        });

        document.querySelectorAll('.edit-supplier').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = normalizeId(e.currentTarget.dataset.id);
                const sup = suppliers.find(s => String(s.id) === String(id));
                if (sup) {
                    document.getElementById('supId').value = sup.id;
                    document.getElementById('supName').value = sup.name;
                    document.getElementById('supPhone').value = sup.phone || '';
                    document.getElementById('supType').value = sup.partnerType || 'both';
                    document.getElementById('supInitialAlmahaba').value = sup.initialBalanceAlmahaba !== undefined ? sup.initialBalanceAlmahaba : (sup.initialBalance || 0);
                    document.getElementById('supInitialCheri').value = sup.initialBalanceCheri || 0;
                    document.getElementById('supplierModalTitle').innerHTML = '<i class="fas fa-edit"></i> تعديل بيانات المورد / العميل';
                    document.getElementById('supplierModal').classList.add('show');
                }
            });
        });

        document.querySelectorAll('.view-supplier').forEach(btn => {
            btn.addEventListener('click', (e) => {
                currentSupplierId = normalizeId(e.currentTarget.dataset.id);
                currentBranchFilter = 'all';
                render();
            });
        });
    }

    /* ═══════════════════════════════════════════════════════════════════════
       2. كشف حساب المورد والعميل التفصيلي (Transactions & Multi-Branch Ledger)
       ═══════════════════════════════════════════════════════════════════════ */
    function renderSupplierDetails(container) {
        const suppliers = window.DB.getSuppliers();
        const sup = suppliers.find(s => String(s.id) === String(currentSupplierId));
        if (!sup) {
            currentSupplierId = null;
            render();
            return;
        }

        const allPartnerTxs = window.DB.getSupplierTxs().filter(t => String(t.supplierId) === String(currentSupplierId));
        // ترتيب زمني تصاعدي بالتواريخ
        allPartnerTxs.sort((a, b) => (a.date || '').localeCompare(b.date || '') || String(a.id).localeCompare(String(b.id)));

        // حساب الأرصدة تفصيلياً لكل فرع
        const initialAlmahaba = sup.initialBalanceAlmahaba !== undefined ? parseFloat(sup.initialBalanceAlmahaba || 0) : parseFloat(sup.initialBalance || 0);
        const initialCheri = parseFloat(sup.initialBalanceCheri || 0);

        let almahabaCredit = 0; // مشتريات
        let almahabaDebit = 0;  // سداد / مبيعات / مرتجع
        let cheriCredit = 0;
        let cheriDebit = 0;

        allPartnerTxs.forEach(tx => {
            const branch = tx.branch || 'almahaba';
            const amt = parseFloat(tx.amount || 0);
            const tp = String(tx.type || '').toLowerCase();
            if (tp === 'purchase' || tp === 'debit' || tp === 'فاتورة شراء') {
                if (branch === 'cheri') cheriCredit += amt;
                else almahabaCredit += amt;
            } else if (tp === 'payment' || tp === 'credit' || tp === 'سداد' || tp === 'return' || tp === 'مرتجع' || tp === 'sales_to_supplier') {
                if (branch === 'cheri') cheriDebit += amt;
                else almahabaDebit += amt;
            }
        });

        const almahabaBalance = initialAlmahaba + almahabaCredit - almahabaDebit;
        const cheriBalance = initialCheri + cheriCredit - cheriDebit;
        const totalNetBalance = almahabaBalance + cheriBalance;

        // فلترة الحركات المعروضة حسب اختيار الفرع
        const displayedTxs = currentBranchFilter === 'all'
            ? allPartnerTxs
            : allPartnerTxs.filter(t => (t.branch || 'almahaba') === currentBranchFilter);

        // حساب الرصيد التراكمي للحركات المعروضة
        let startingBalance = 0;
        if (currentBranchFilter === 'all') startingBalance = initialAlmahaba + initialCheri;
        else if (currentBranchFilter === 'almahaba') startingBalance = initialAlmahaba;
        else if (currentBranchFilter === 'cheri') startingBalance = initialCheri;

        let runningBalance = startingBalance;
        let totalDisplayedCredit = 0;
        let totalDisplayedDebit = 0;

        const processedTxs = displayedTxs.map(tx => {
            let debit = 0;
            let credit = 0;
            const amount = parseFloat(tx.amount || 0);

            const tp2 = String(tx.type || '').toLowerCase();
            if (tp2 === 'purchase' || tp2 === 'debit' || tp2 === 'فاتورة شراء') {
                credit = amount;
                totalDisplayedCredit += credit;
                runningBalance += credit;
            } else if (tp2 === 'payment' || tp2 === 'credit' || tp2 === 'سداد' || tp2 === 'return' || tp2 === 'مرتجع' || tp2 === 'sales_to_supplier') {
                debit = amount;
                totalDisplayedDebit += debit;
                runningBalance -= debit;
            }

            return {
                ...tx,
                branch: tx.branch || 'almahaba',
                debit,
                credit,
                runningBalance
            };
        });

        const typeLabels = {
            purchase: '<span class="badge" style="background:#ef4444; color:#fff;">فاتورة مشتريات (دائن +)</span>',
            payment: '<span class="badge" style="background:#10b981; color:#fff;">سداد دفعة (مدين -)</span>',
            sales_to_supplier: '<span class="badge" style="background:#3b82f6; color:#fff;">مبيعات للطرف (مدين -)</span>',
            return: '<span class="badge" style="background:#f59e0b; color:#fff;">مرتجع بضاعة (مدين -)</span>'
        };

        const paymentMethods = {
            cash: 'كاش',
            visa: 'فيزا',
            instapay: 'إنستا باي',
            vf73: 'فودافون 73',
            vf88: 'فودافون 88',
            deferred: 'آجل',
            none: '-'
        };

        const activeStoreDefault = window.DB.getActiveStore() === 'cheri' ? 'cheri' : 'almahaba';

        container.innerHTML = `
            <div class="supplier-details-page">
                <!-- شريط الرأس -->
                <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 20px;">
                    <div>
                        <button class="btn btn-secondary btn-sm" id="backToSuppliers" style="margin-bottom: 8px;">
                            <i class="fas fa-arrow-right"></i> رجوع لقائمة الموردين والعملاء
                        </button>
                        <h2 style="margin: 0;">كشف حساب: <span style="color:#0d9488;">${sup.name}</span></h2>
                        <span style="font-size:0.85rem; color:var(--text-muted);">هاتف: ${sup.phone || 'غير مسجل'}</span>
                    </div>
                    <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
                        ${(Math.abs(almahabaBalance) > 0.01 || Math.abs(cheriBalance) > 0.01) ? `
                        <button class="btn btn-warning print-hidden" id="settleAccountBtn" style="padding: 8px 16px; font-weight: bold;">
                            <i class="fas fa-balance-scale"></i> تسوية وتصفير الحساب
                        </button>` : ''}
                        <button class="btn btn-info print-hidden" id="mergePartnerManualBtn" style="padding: 8px 14px; font-weight: bold;"><i class="fas fa-link"></i> ربط / دمج مع مورد آخر</button>
                        <button class="btn btn-success print-hidden" id="printLedgerBtn" style="padding: 8px 16px; font-weight: bold;">
                            <i class="fas fa-print"></i> طباعة كشف الحساب التفصيلي (PDF)
                        </button>
                    </div>
                </div>

                <!-- ═══════════════ صناديق ملخص الأرصدة بالمحلين ═══════════════ -->
                <div class="stats-grid" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:15px; margin-bottom:20px;">
                    <!-- رصيد محل المحبة -->
                    <div class="stat-card glass-card" style="padding:15px; border-radius:10px; border-right: 4px solid #0d9488; background: var(--card-bg, #fff);">
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <span style="font-weight: bold; color: #0d9488;">🏪 حساب محل المحبة</span>
                            <small style="color: var(--text-muted); font-size:0.75rem;">(افتتاحي: ${window.formatCurrency(initialAlmahaba)})</small>
                        </div>
                        <h3 class="${almahabaBalance > 0 ? 'text-danger' : (almahabaBalance < 0 ? 'text-success' : '')}" style="margin: 8px 0 4px; font-size: 1.4rem;">
                            ${window.formatCurrency(Math.abs(almahabaBalance))}
                        </h3>
                        <span style="font-size: 0.8rem; font-weight: bold; color: ${almahabaBalance > 0 ? '#dc2626' : (almahabaBalance < 0 ? '#059669' : '#64748b')};">
                            ${almahabaBalance > 0 ? '● مستحق له علينا بالمحبة' : (almahabaBalance < 0 ? '● مستحق لنا عليه بالمحبة' : '● خالص بالمحبة')}
                        </span>
                    </div>

                    <!-- رصيد بيت الشيري -->
                    <div class="stat-card glass-card" style="padding:15px; border-radius:10px; border-right: 4px solid #e11d48; background: var(--card-bg, #fff);">
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <span style="font-weight: bold; color: #e11d48;">🍒 حساب بيت الشيري</span>
                            <small style="color: var(--text-muted); font-size:0.75rem;">(افتتاحي: ${window.formatCurrency(initialCheri)})</small>
                        </div>
                        <h3 class="${cheriBalance > 0 ? 'text-danger' : (cheriBalance < 0 ? 'text-success' : '')}" style="margin: 8px 0 4px; font-size: 1.4rem;">
                            ${window.formatCurrency(Math.abs(cheriBalance))}
                        </h3>
                        <span style="font-size: 0.8rem; font-weight: bold; color: ${cheriBalance > 0 ? '#dc2626' : (cheriBalance < 0 ? '#059669' : '#64748b')};">
                            ${cheriBalance > 0 ? '● مستحق له علينا ببيت الشيري' : (cheriBalance < 0 ? '● مستحق لنا عليه ببيت الشيري' : '● خالص ببيت الشيري')}
                        </span>
                    </div>

                    <!-- صافي الحساب العام المجمع -->
                    <div class="stat-card glass-card" style="padding:15px; border-radius:10px; border-right: 4px solid #6366f1; background: linear-gradient(135deg, rgba(99, 102, 241, 0.08), rgba(139, 92, 246, 0.08));">
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <span style="font-weight: bold; color: #6366f1;">⚖️ صافي الحساب العام المجمع</span>
                            <span class="badge" style="background:#6366f1; color:#fff; font-size:0.75rem;">المحلين معاً</span>
                        </div>
                        <h3 class="${totalNetBalance > 0 ? 'text-danger' : (totalNetBalance < 0 ? 'text-success' : '')}" style="margin: 8px 0 4px; font-size: 1.5rem; font-weight: 800;">
                            ${window.formatCurrency(Math.abs(totalNetBalance))}
                        </h3>
                        <span style="font-size: 0.85rem; font-weight: bold; color: ${totalNetBalance > 0 ? '#dc2626' : (totalNetBalance < 0 ? '#059669' : '#64748b')};">
                            ${totalNetBalance > 0 ? '● إجمالي الصافي النهائي: له علينا' : (totalNetBalance < 0 ? '● إجمالي الصافي النهائي: لنا عليه' : '● الحساب الإجمالي خالص تماماً')}
                        </span>
                    </div>
                </div>

                <div class="split-layout">
                    <!-- نموذج تسجيل حركة جديدة -->
                    <div class="form-section glass-card" style="padding: 20px; border-radius: 12px;">
                        <h3 style="margin-top: 0; margin-bottom: 15px; font-size: 1.15rem; color: #0d9488;">
                            <i class="fas fa-file-invoice-dollar"></i> تسجيل معاملة جديدة
                        </h3>
                        <form id="supTxForm">
                            <!-- اختيار المحل / الفرع -->
                            <div class="form-group" style="margin-bottom: 12px;">
                                <label style="font-weight: bold; display: block; margin-bottom: 4px;">المحل / الفرع التابع له المعاملة *</label>
                                <select id="txBranch" required class="input-field" style="width: 100%; padding: 8px; font-weight: bold;">
                                    <option value="almahaba" ${activeStoreDefault === 'almahaba' ? 'selected' : ''}>🏪 محل المحبة</option>
                                    <option value="cheri" ${activeStoreDefault === 'cheri' ? 'selected' : ''}>🍒 محل بيت الشيري</option>
                                </select>
                            </div>

                            <!-- نوع الحركة -->
                            <div class="form-group" style="margin-bottom: 12px;">
                                <label style="font-weight: bold; display: block; margin-bottom: 4px;">نوع الحركة *</label>
                                <select id="txType" required class="input-field" style="width: 100%; padding: 8px;">
                                    <option value="purchase">فاتورة مشتريات بضاعة منه (دائن + تزيد حسابه لصالحه)</option>
                                    <option value="payment">سداد دفعة نقدية / بنكية له (مدين - تقلل حسابه أو تسدد دينه)</option>
                                    <option value="sales_to_supplier">فاتورة مبيعات بضاعة له (مدين - تقلل حسابه أو تجعله مديناً)</option>
                                    <option value="return">مرتجع بضاعة (مدين - يقلل حسابه)</option>
                                </select>
                            </div>

                            <div style="display: flex; gap: 10px; margin-bottom: 12px;">
                                <div class="form-group" style="flex: 1;">
                                    <label style="font-weight: bold; display: block; margin-bottom: 4px;">التاريخ *</label>
                                    <input type="date" id="txDate" class="input-field" required value="${new Date().toISOString().split('T')[0]}" style="width: 100%; padding: 8px;">
                                </div>
                                <div class="form-group" style="flex: 1;">
                                    <label style="font-weight: bold; display: block; margin-bottom: 4px;">المبلغ (ج.م) *</label>
                                    <input type="number" id="txAmount" class="input-field" min="1" step="0.5" required style="width: 100%; padding: 8px; font-weight: bold;">
                                </div>
                            </div>

                            <div class="form-group" id="purchasePayModeGroup" style="margin-bottom: 12px; background: rgba(14,165,233,0.06); padding: 10px; border-radius: 8px; border: 1px solid rgba(14,165,233,0.25);">
                                <label style="font-weight: bold; display: block; margin-bottom: 6px;">⚖️ حالة الدفع للفاتورة</label>
                                <select id="txPurchasePayMode" class="input-field" style="width: 100%; padding: 8px; margin-bottom: 8px;">
                                    <option value="deferred">⏳ آجل بالكامل (الفاتورة كلها عليا)</option>
                                    <option value="partial">⚖️ دفع جزء والباقي آجل</option>
                                    <option value="full">💵 مدفوع بالكامل الآن</option>
                                </select>
                                <div id="txPartialWrap" style="display:none; margin-top: 6px;">
                                    <label style="font-weight: bold; display: block; margin-bottom: 4px; font-size:0.85rem;">المبلغ المدفوع الآن (ج.م)</label>
                                    <input type="number" id="txPaidPart" class="input-field" min="0" step="0.5" placeholder="مثال: 5000" style="width: 100%; padding: 8px;">
                                    <div id="txRemainingHint" style="font-size:0.82rem; color:#f59e0b; margin-top:4px; font-weight:bold;"></div>
                                </div>
                            </div>

                            <div class="form-group" id="paymentMethodGroup" style="display:none; margin-bottom: 12px;">
                                <label style="font-weight: bold; display: block; margin-bottom: 4px;">طريقة الدفع للجزء المدفوع</label>
                                <select id="txPaymentMethod" class="input-field" style="width: 100%; padding: 8px;">
                                    <option value="cash">كاش (من الخزنة)</option>
                                    <option value="visa">فيزا / بنك</option>
                                    <option value="instapay">إنستا باي (من الفيزا)</option>
                                    <option value="vf73">فودافون كاش (73)</option>
                                    <option value="vf88">فودافون كاش (88)</option>
                                </select>
                            </div>

                            <div class="form-group" style="margin-bottom: 12px;">
                                <label style="font-weight: bold; display: block; margin-bottom: 4px;">رقم الفاتورة / مرجع التحويل</label>
                                <input type="text" id="txInvoiceNo" class="input-field" style="width: 100%; padding: 8px;">
                            </div>

                            <div class="form-group" style="margin-bottom: 12px;">
                                <label style="font-weight: bold; display: block; margin-bottom: 4px;">صورة الفاتورة / الإيصال</label>
                                <input type="file" id="txImage" accept="image/*" class="input-field" style="width: 100%;">
                            </div>

                            <div class="form-group" style="margin-bottom: 12px;">
                                <label style="font-weight: bold; display: block; margin-bottom: 4px;">ملاحظات</label>
                                <textarea id="txNotes" rows="2" class="input-field" style="width: 100%; padding: 8px;"></textarea>
                            </div>

                            <div class="form-group" style="display:flex; align-items:center; gap:8px; margin-bottom: 15px;">
                                <input type="checkbox" id="txHistorical" style="width:auto; cursor:pointer;">
                                <label for="txHistorical" style="margin:0; font-weight:normal; cursor:pointer; font-size:0.85rem;">معاملة تاريخية (رصيد سابق لا يؤثر على الخزنة الحالية)</label>
                            </div>

                            <button type="submit" class="btn btn-primary w-100" style="padding: 10px; font-weight: bold; background: linear-gradient(135deg, #0d9488, #059669);">
                                <i class="fas fa-check"></i> حفظ المعاملة
                            </button>
                        </form>
                    </div>

                    <!-- سجل الحركات بالتسلسل الزمني وفلترة الفروع -->
                    <div class="table-section glass-card" style="padding: 20px; border-radius: 12px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px; flex-wrap:wrap; gap:10px;">
                            <div>
                                <h3 style="margin:0; font-size: 1.15rem;"><i class="fas fa-list-ol"></i> كشف الحساب بالتسلسل الزمني</h3>
                                <span style="font-size:0.8rem; color:var(--text-muted);">مرتب تصاعدياً من الأقدم للأحدث</span>
                            </div>

                            <!-- فلترة عرض الحركات حسب المحل والشهر والنوع -->
                            <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center;">
                                <button class="btn btn-sm ${currentBranchFilter === 'all' ? 'btn-primary' : 'btn-secondary'} branch-filter-btn" data-branch="all">🌐 كل المحلات</button>
                                <button class="btn btn-sm ${currentBranchFilter === 'almahaba' ? 'btn-primary' : 'btn-secondary'} branch-filter-btn" data-branch="almahaba">🏪 المحبة فقط</button>
                                <button class="btn btn-sm ${currentBranchFilter === 'cheri' ? 'btn-primary' : 'btn-secondary'} branch-filter-btn" data-branch="cheri">🍒 بيت الشيري فقط</button>
                                <select id="detailMonthFilter" class="input-field" style="padding:4px 8px; width:auto;">
                                    <option value="all" ${currentDetailMonthFilter === 'all' ? 'selected' : ''}>📅 كل الشهور</option>
                                    ${[...new Set(allPartnerTxs.map(t => (t.date || '').slice(0, 7)).filter(Boolean))].sort().reverse().map(m =>
                                        `<option value="${m}" ${currentDetailMonthFilter === m ? 'selected' : ''}>${m}</option>`
                                    ).join('')}
                                </select>
                                <select id="detailTypeFilter" class="input-field" style="padding:4px 8px; width:auto;">
                                    <option value="all" ${currentDetailTypeFilter === 'all' ? 'selected' : ''}>كل الحركات</option>
                                    <option value="purchase" ${currentDetailTypeFilter === 'purchase' ? 'selected' : ''}>📦 مشتريات فقط</option>
                                    <option value="payment" ${currentDetailTypeFilter === 'payment' ? 'selected' : ''}>💵 سداد فقط</option>
                                    <option value="return" ${currentDetailTypeFilter === 'return' ? 'selected' : ''}>↩️ مرتجعات فقط</option>
                                    <option value="sales_to_supplier" ${currentDetailTypeFilter === 'sales_to_supplier' ? 'selected' : ''}>📤 مبيعات للمورد فقط</option>
                                    <option value="manual_only" ${currentDetailTypeFilter === 'manual_only' ? 'selected' : ''}>✍️ اليدوي فقط</option>
                                </select>
                            </div>
                        </div>

                        <div class="table-responsive" style="max-height: 550px; overflow-y: auto;">
                            <table class="table" style="font-size: 0.88rem;">
                                <thead style="position: sticky; top: 0; background: var(--bg-hover, #f1f5f9); z-index: 2;">
                                    <tr>
                                        <th style="width:100px;">التاريخ</th>
                                        <th style="width:110px;">المحل / الفرع</th>
                                        <th>نوع الحركة</th>
                                        <th>رقم الفاتورة</th>
                                        <th style="color:#10b981;">مدين (-)</th>
                                        <th style="color:#ef4444;">دائن (+)</th>
                                        <th>الرصيد التراكمي</th>
                                        <th>طريقة الدفع</th>
                                        <th class="print-hidden">ملاحظات</th>
                                        <th class="print-hidden">إجراءات</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr style="background: rgba(255,255,255,0.05); font-weight: bold;">
                                        <td>-</td>
                                        <td><span class="badge" style="background:#6b7280; color:#fff;">الكل</span></td>
                                        <td><span class="badge" style="background:#6b7280; color:#fff;">رصيد افتتاحي</span></td>
                                        <td>-</td>
                                        <td style="color:#10b981;">-</td>
                                        <td style="color:#ef4444;">-</td>
                                        <td><strong>${window.formatCurrency(startingBalance)}</strong></td>
                                        <td>-</td>
                                        <td class="print-hidden">-</td>
                                        <td class="print-hidden">-</td>
                                    </tr>
                                    ${processedTxs.filter(tx => {
                                        if (currentDetailMonthFilter !== 'all' && !(tx.date || '').startsWith(currentDetailMonthFilter)) return false;
                                        if (currentDetailTypeFilter === 'manual_only') { if (isPdfTx(tx)) return false; } else if (currentDetailTypeFilter !== 'all' && tx.type !== currentDetailTypeFilter) return false;
                                        return true;
                                    }).map(tx => {
                                        const branchBadge = tx.branch === 'cheri' 
                                            ? '<span class="badge" style="background:rgba(225, 29, 72, 0.15); color:#e11d48; border:1px solid #e11d48; font-weight:bold;">🍒 بيت الشيري</span>'
                                            : '<span class="badge" style="background:rgba(13, 148, 136, 0.15); color:#0d9488; border:1px solid #0d9488; font-weight:bold;">🏪 المحبة</span>';

                                        return `
                                        <tr>
                                            <td><strong>${tx.date}</strong></td>
                                            <td>${branchBadge}</td>
                                            <td>${typeLabels[tx.type] || tx.type} ${isPdfTx(tx) ? '<small style="opacity:0.75;">(📄 PDF)</small>' : '<small style="color:#6d28d9;font-weight:bold;">(✍️ يدوي)</small>'}</td>
                                            <td>${tx.invoiceNo || '-'}</td>
                                            <td style="color:#10b981; font-weight:bold;">${tx.debit > 0 ? window.formatCurrency(tx.debit) : '-'}</td>
                                            <td style="color:#ef4444; font-weight:bold;">${tx.credit > 0 ? window.formatCurrency(tx.credit) : '-'}</td>
                                            <td><strong class="${tx.runningBalance > 0 ? 'text-danger' : 'text-success'}">${window.formatCurrency(tx.runningBalance)}</strong></td>
                                            <td>${paymentMethods[tx.paymentMethod] || '-'}</td>
                                            <td class="print-hidden">${tx.notes ? `<small>${tx.notes}</small>` : '-'}</td>
                                            <td class="print-hidden" style="text-align:center; white-space:nowrap;">
                                                ${tx.image ? `<button class="btn btn-sm btn-info" onclick="window.Treasury.viewAttachment('${tx.id}')" title="عرض المرفق" style="padding: 2px 6px; margin-left: 4px;"><i class="fas fa-image"></i></button>` : ''}
                                                <button class="btn btn-sm btn-warning edit-tx" data-id="${tx.id}" title="تعديل المعاملة وطريقة الدفع" style="padding: 2px 6px; margin-left: 4px;"><i class="fas fa-edit"></i></button><button class="btn btn-sm btn-danger delete-tx" data-id="${tx.id}" title="حذف الحركة" style="padding: 2px 6px;"><i class="fas fa-trash"></i></button>
                                            </td>
                                        </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                                <tfoot>
                                    <tr style="background:var(--bg-hover, #f1f5f9); font-weight:bold;">
                                        <td colspan="4" style="text-align:center;">إجمالي الفترة المعروضة</td>
                                        <td style="color:#10b981;">${window.formatCurrency(totalDisplayedDebit)}</td>
                                        <td style="color:#dc2626;">${window.formatCurrency(totalDisplayedCredit)}</td>
                                        <td style="color:${runningBalance > 0 ? '#dc2626' : '#059669'}; font-size:1.05rem;">${window.formatCurrency(runningBalance)}</td>
                                        <td colspan="3"></td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </div>
                </div>
            </div>
        `;

        attachSupplierDetailsEvents(sup, processedTxs, almahabaBalance, cheriBalance, totalNetBalance);
    }

    function attachSupplierDetailsEvents(sup, processedTxs, almahabaBalance, cheriBalance, totalNetBalance) {
        const mergeManualBtn = document.getElementById('mergePartnerManualBtn');
        if (mergeManualBtn) {
            mergeManualBtn.addEventListener('click', () => {
                const others = window.DB.getSuppliers().filter(s => String(s.id) !== String(sup.id));
                if (others.length === 0) return;
                let ov = document.getElementById('mergePartnerModal');
                if (!ov) {
                    ov = document.createElement('div');
                    ov.id = 'mergePartnerModal';
                    ov.className = 'modal-overlay';
                    document.body.appendChild(ov);
                }
                ov.innerHTML = `
                    <div class="modal" style="max-width:460px;width:95%;">
                        <div class="modal-header">
                            <h3>🔗 دمج "${sup.name}" مع حساب آخر</h3>
                            <button class="modal-close" onclick="document.getElementById('mergePartnerModal').classList.remove('show')">&times;</button>
                        </div>
                        <form id="mergePartnerForm" style="display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden;">
                            <div class="modal-body">
                                <p style="font-size:0.88rem;color:var(--text-muted);margin-top:0;">
                                    لو كان للمورد ده حساب تاني بنفس الشخص (مثلاً واحد جاي من الـ PDF والتاني أنت مسجله باسم مختلف شوية)، اختاره هنا لضم كل الفواتير والسدادات والمرتجعات والمبيعات في حساب واحد فوراً.
                                </p>
                                <div class="form-group">
                                    <label style="font-weight:bold;">اختر المورد المراد ضم حركاته هنا (أو الدمج إليه):</label>
                                    <select id="mergeOtherSelect" class="input-field" required style="width:100%;padding:8px;font-weight:bold;">
                                        ${others.map(o => `<option value="${o.id}">${o.name}</option>`).join('')}
                                    </select>
                                </div>
                                <div class="form-group" style="margin-top:10px;">
                                    <label style="font-weight:bold;">الاسم النهائي المعتمد بعد الدمج:</label>
                                    <select id="mergeDirectionSelect" class="input-field" style="width:100%;padding:8px;">
                                        <option value="keep_current">الإبقاء على اسم: "${sup.name}"</option>
                                        <option value="keep_other">استخدام اسم المورد المختار أعلاه</option>
                                    </select>
                                </div>
                            </div>
                            <div class="modal-footer">
                                <button type="submit" class="btn btn-primary">🔗 تأكيد الدمج الفوري</button>
                                <button type="button" class="btn btn-secondary" onclick="document.getElementById('mergePartnerModal').classList.remove('show')">إلغاء</button>
                            </div>
                        </form>
                    </div>
                `;
                ov.classList.add('show');
                document.getElementById('mergePartnerForm').onsubmit = (ev) => {
                    ev.preventDefault();
                    const otherId = document.getElementById('mergeOtherSelect').value;
                    const dir = document.getElementById('mergeDirectionSelect').value;
                    if (!otherId) return;
                    const targetId = dir === 'keep_other' ? otherId : sup.id;
                    const sourceId = dir === 'keep_other' ? sup.id : otherId;
                    if (window.DB.mergeSuppliers(targetId, sourceId)) {
                        currentSupplierId = targetId;
                        ov.classList.remove('show');
                        window.showToast('✅ تم دمج الحسابين وخصم كل السدادات والمرتجعات بنجاح!', 'success');
                        render();
                    }
                };
            });
        }

        document.getElementById('backToSuppliers').addEventListener('click', () => {
            currentSupplierId = null;
            render();
        });

        // أزرار فلترة الفروع
        document.querySelectorAll('.branch-filter-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                currentBranchFilter = e.currentTarget.dataset.branch;
                render();
            });
        });

        // نوع الحركة وتأثير طريقة الدفع وحالة الدفع (آجل / جزء / كاش)
        const txType = document.getElementById('txType');
        const paymentMethodGroup = document.getElementById('paymentMethodGroup');
        const purchasePayModeGroup = document.getElementById('purchasePayModeGroup');
        const txPurchasePayMode = document.getElementById('txPurchasePayMode');
        const txPartialWrap = document.getElementById('txPartialWrap');
        const txPaidPart = document.getElementById('txPaidPart');
        const txAmountInput = document.getElementById('txAmount');
        const txRemainingHint = document.getElementById('txRemainingHint');

        const syncPayFields = () => {
            const t = txType ? txType.value : 'purchase';
            const pm = txPurchasePayMode ? txPurchasePayMode.value : 'deferred';
            if (purchasePayModeGroup) purchasePayModeGroup.style.display = (t === 'purchase') ? 'block' : 'none';
            if (txPartialWrap) txPartialWrap.style.display = (t === 'purchase' && pm === 'partial') ? 'block' : 'none';
            if (paymentMethodGroup) {
                paymentMethodGroup.style.display = (t === 'payment' || (t === 'purchase' && pm !== 'deferred')) ? 'block' : 'none';
            }
            if (txRemainingHint && t === 'purchase' && pm === 'partial') {
                const tot = parseFloat(txAmountInput?.value || 0);
                const paid = parseFloat(txPaidPart?.value || 0);
                const rem = Math.max(0, tot - paid);
                txRemainingHint.textContent = `⏳ المتبقي آجل علينا: ${window.formatCurrency(rem)}`;
            }
        };

        if (txType) txType.addEventListener('change', syncPayFields);
        if (txPurchasePayMode) txPurchasePayMode.addEventListener('change', syncPayFields);
        if (txPaidPart) txPaidPart.addEventListener('input', syncPayFields);
        if (txAmountInput) txAmountInput.addEventListener('input', syncPayFields);
        syncPayFields();

        const detMonth = document.getElementById('detailMonthFilter');
        if (detMonth) detMonth.addEventListener('change', (e) => { currentDetailMonthFilter = e.target.value; render(); });
        const detType = document.getElementById('detailTypeFilter');
        if (detType) detType.addEventListener('change', (e) => { currentDetailTypeFilter = e.target.value; render(); });

        // تعديل معاملة وطريقة الدفع بحرية
        document.querySelectorAll('.edit-tx').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = normalizeId(e.currentTarget.dataset.id);
                const tx = window.DB.getSupplierTxs().find(t => String(t.id) === String(id));
                if (!tx) return;

                let ov = document.getElementById('editSupTxModal');
                if (!ov) {
                    ov = document.createElement('div');
                    ov.id = 'editSupTxModal';
                    ov.className = 'modal-overlay';
                    document.body.appendChild(ov);
                }
                const pm = tx.paymentMethod || 'cash';
                ov.innerHTML = `
                    <div class="modal" style="max-width:460px;width:95%;">
                        <div class="modal-header">
                            <h3>✏️ تعديل معاملة / طريقة الدفع</h3>
                            <button class="modal-close" onclick="document.getElementById('editSupTxModal').classList.remove('show')">&times;</button>
                        </div>
                        <form id="editSupTxForm" style="display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden;">
                            <div class="modal-body">
                                <div class="form-group" style="margin-bottom:10px;">
                                    <label>المحل / الفرع</label>
                                    <select id="edTxBranch" class="input-field">
                                        <option value="almahaba" ${tx.branch === 'almahaba' ? 'selected' : ''}>🏪 محل المحبة</option>
                                        <option value="cheri" ${tx.branch === 'cheri' ? 'selected' : ''}>🍒 بيت الشيري</option>
                                    </select>
                                </div>
                                <div class="form-group" style="margin-bottom:10px;">
                                    <label>نوع الحركة</label>
                                    <select id="edTxType" class="input-field">
                                        <option value="purchase" ${tx.type === 'purchase' ? 'selected' : ''}>📦 فاتورة مشتريات (له)</option>
                                        <option value="payment" ${tx.type === 'payment' ? 'selected' : ''}>💵 دفعة سداد للمورد (خصم من حسابه)</option>
                                        <option value="return" ${tx.type === 'return' ? 'selected' : ''}>↩️ مرتجع بضاعة للمورد</option>
                                        <option value="sales_to_supplier" ${tx.type === 'sales_to_supplier' ? 'selected' : ''}>🏷️ مبيعات للمورد/العميل</option>
                                    </select>
                                </div>
                                <div class="form-group" style="margin-bottom:10px;">
                                    <label>طريقة الدفع</label>
                                    <select id="edTxPayMethod" class="input-field">
                                        <option value="cash" ${pm === 'cash' ? 'selected' : ''}>💵 كاش (نقدي)</option>
                                        <option value="visa" ${pm === 'visa' ? 'selected' : ''}>💳 فيزا / تحويل بنكي</option>
                                        <option value="instapay" ${pm === 'instapay' ? 'selected' : ''}>📱 انستا باي (InstaPay)</option>
                                        <option value="vf73" ${pm === 'vf73' ? 'selected' : ''}>📲 فودافون كاش (73)</option>
                                        <option value="vf88" ${pm === 'vf88' ? 'selected' : ''}>📲 فودافون كاش (88)</option>
                                        <option value="deferred" ${pm === 'deferred' ? 'selected' : ''}>⏳ آجل (بدون دفع الآن)</option>
                                    </select>
                                </div>
                                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
                                    <div><label>المبلغ</label><input type="number" step="0.01" id="edTxAmount" class="input-field" value="${tx.amount || 0}" required></div>
                                    <div><label>التاريخ</label><input type="date" id="edTxDate" class="input-field" value="${tx.date || ''}" required></div>
                                </div>
                                <div class="form-group" style="margin-bottom:10px;">
                                    <label>ملاحظات</label>
                                    <input type="text" id="edTxNotes" class="input-field" value="${String(tx.notes || '').replace(/"/g, '&quot;')}">
                                </div>
                                ${tx.type === 'purchase' ? `
                                <div class="form-group" style="background:rgba(16,185,129,0.08);padding:10px;border-radius:8px;border:1px solid rgba(16,185,129,0.3);">
                                    <label style="font-weight:bold;color:#10b981;">⚖️ دفع جزء من الفاتورة الآن والباقي آجل (اختياري)</label>
                                    <input type="number" step="0.01" min="0" id="edTxPayNow" class="input-field" placeholder="اكتب المبلغ المدفوع الآن (اتركه 0 لو كلها آجل)" value="0">
                                </div>` : ''}
                            </div>
                            <div class="modal-footer">
                                <button type="submit" class="btn btn-primary">💾 حفظ التعديل</button>
                                <button type="button" class="btn btn-secondary" onclick="document.getElementById('editSupTxModal').classList.remove('show')">إلغاء</button>
                            </div>
                        </form>
                    </div>
                `;
                ov.classList.add('show');
                document.getElementById('editSupTxForm').addEventListener('submit', (ev) => {
                    ev.preventDefault();
                    const edBranch = document.getElementById('edTxBranch').value;
                    const edType = document.getElementById('edTxType').value;
                    const edPM = document.getElementById('edTxPayMethod').value;
                    const edAmt = parseFloat(document.getElementById('edTxAmount').value) || 0;
                    const edDate = document.getElementById('edTxDate').value;
                    const edNotes = document.getElementById('edTxNotes').value.trim();

                    window.DB.updateSupplierTx(tx.id, {
                        branch: edBranch,
                        type: edType,
                        paymentMethod: edPM,
                        amount: edAmt,
                        date: edDate,
                        notes: edNotes
                    });

                    const payNow = parseFloat(document.getElementById('edTxPayNow')?.value || 0);
                    if (edType === 'purchase' && payNow > 0) {
                        const rem = Math.max(0, Math.round((edAmt - payNow) * 100) / 100);
                        window.DB.addSupplierTx({
                            supplierId: tx.supplierId,
                            branch: edBranch,
                            type: 'payment',
                            date: edDate,
                            amount: Math.min(edAmt, payNow),
                            paymentMethod: edPM === 'deferred' ? 'cash' : edPM,
                            invoiceNo: tx.invoiceNo || '',
                            notes: rem > 0 ? `سداد جزء من فاتورة${tx.invoiceNo ? ' #' + tx.invoiceNo : ''} (المتبقي آجل: ${rem})` : `سداد كامل فاتورة${tx.invoiceNo ? ' #' + tx.invoiceNo : ''}`
                        });
                    }

                    ov.classList.remove('show');
                    window.showToast('✅ تم تعديل المعاملة بنجاح', 'success');
                    render();
                });
            });
        });

        // حذف حركة
        document.querySelectorAll('.delete-tx').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = normalizeId(e.currentTarget.dataset.id);
                window.showConfirm('تأكيد الحذف', 'هل أنت متأكد من حذف هذه المعاملة؟', () => {
                    window.DB.deleteSupplierTx(id);
                    window.showToast('تم حذف المعاملة', 'info');
                    render();
                });
            });
        });

        // تسوية وتصفير الحساب (بدون التأثير على كاش الدرج)
        const settleBtn = document.getElementById('settleAccountBtn');
        if (settleBtn) {
            settleBtn.addEventListener('click', () => {
                const targetBranch = currentBranchFilter !== 'all' ? currentBranchFilter : 'all';
                const balAlm = Math.round(almahabaBalance * 100) / 100;
                const balCh = Math.round(cheriBalance * 100) / 100;
                const msg = targetBranch === 'almahaba'
                    ? `هل تريد تصفير حساب محل المحبة (${window.formatCurrency(Math.abs(balAlm))})؟`
                    : (targetBranch === 'cheri'
                        ? `هل تريد تصفير حساب بيت الشيري (${window.formatCurrency(Math.abs(balCh))})؟`
                        : `هل تريد تسوية وتصفير رصيد "${sup.name}" بالكامل ليصبح 0.00؟\n(المحبة: ${window.formatCurrency(balAlm)} | بيت الشيري: ${window.formatCurrency(balCh)})\n\nملاحظة: التسوية محاسبية فقط ولن تؤثر على رصيد الكاش في الخزنة.`);
                if (!confirm(msg)) return;
                const reason = prompt('سبب / ملاحظة التسوية:', 'تسوية وتصفية حساب') || 'تسوية وتصفية حساب';
                const today = new Date().toISOString().split('T')[0];

                const addSettle = (branch, bal) => {
                    if (Math.abs(bal) < 0.01) return;
                    window.DB.addSupplierTx({
                        id: `settle_${branch}_${Date.now()}_${Math.floor(Math.random()*1000)}`,
                        supplierId: sup.id,
                        branch: branch,
                        date: today,
                        type: bal > 0 ? 'payment' : 'purchase',
                        amount: Math.abs(bal),
                        paymentMethod: 'cash',
                        historical: true,
                        isSettlement: true,
                        notes: `⚖️ تسوية رصيد: ${reason}`
                    });
                };

                if (targetBranch === 'all' || targetBranch === 'almahaba') addSettle('almahaba', balAlm);
                if (targetBranch === 'all' || targetBranch === 'cheri') addSettle('cheri', balCh);

                window.showToast('✅ تم تسوية وتصفير الحساب بنجاح!', 'success');
                render();
            });
        }

        // طباعة كشف الحساب التفصيلي PDF
        const printBtn = document.getElementById('printLedgerBtn');
        if (printBtn) {
            printBtn.addEventListener('click', () => {
                printSupplierLedger(sup, processedTxs, almahabaBalance, cheriBalance, totalNetBalance);
            });
        }

        // حفظ المعاملة
        document.getElementById('supTxForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fileInput = document.getElementById('txImage');
            let imageBase64 = null;
            if (fileInput && fileInput.files.length > 0) {
                try {
                    imageBase64 = await readFileAsDataURL(fileInput.files[0]);
                } catch (err) {
                    window.showToast('فشل في قراءة الصورة', 'error');
                    return;
                }
            }

            const branch = document.getElementById('txBranch').value;
            const amount = parseFloat(document.getElementById('txAmount').value);
            const date = document.getElementById('txDate').value;
            const type = txType.value;
            const purPayMode = (type === 'purchase' && txPurchasePayMode) ? txPurchasePayMode.value : 'deferred';
            const selPayMethod = document.getElementById('txPaymentMethod').value;
            const paymentMethod = (type === 'payment') ? selPayMethod : (type === 'purchase' ? (purPayMode === 'deferred' ? 'deferred' : selPayMethod) : 'none');
            const invoiceNo = document.getElementById('txInvoiceNo').value.trim();
            const notes = document.getElementById('txNotes').value.trim();
            const historical = document.getElementById('txHistorical').checked;

            const tx = {
                supplierId: currentSupplierId,
                branch,
                type,
                date,
                amount,
                paymentMethod,
                invoiceNo,
                notes,
                image: imageBase64,
                historical
            };

            window.DB.addSupplierTx(tx);

            // إذا كانت فاتورة مشتريات مدفوعة بالكامل أو مدفوع منها جزء والباقي آجل، نسجل دفعة السداد فوراً
            if (type === 'purchase' && (purPayMode === 'full' || purPayMode === 'partial')) {
                const paidAmt = purPayMode === 'full' ? amount : Math.min(amount, Math.max(0, parseFloat(txPaidPart?.value || 0)));
                if (paidAmt > 0) {
                    const remAmt = Math.round((amount - paidAmt) * 100) / 100;
                    window.DB.addSupplierTx({
                        supplierId: currentSupplierId,
                        branch,
                        type: 'payment',
                        date,
                        amount: paidAmt,
                        paymentMethod: selPayMethod,
                        invoiceNo,
                        notes: remAmt > 0 ? `سداد جزء من فاتورة${invoiceNo ? ' #' + invoiceNo : ''} (المتبقي آجل: ${remAmt})` : `سداد كامل فاتورة${invoiceNo ? ' #' + invoiceNo : ''}`,
                        historical
                    });
                }
            }

            // إذا كانت حركة سداد غير تاريخية ولها طريقة دفع نقدية أو بنكية، نسمعها في حركة الخزنة لنفس الفرع!
            if (!historical && type === 'payment' && paymentMethod !== 'deferred' && paymentMethod !== 'none') {
                if (window.DB.addTreasuryTx) {
                    window.DB.addTreasuryTx({
                        id: Date.now(),
                        branch,
                        date,
                        type: 'supplier_payment',
                        amount,
                        paymentMethod,
                        supplierId: currentSupplierId,
                        invoiceNo,
                        notes: `سداد دفعة للمورد/العميل: ${sup.name} ${notes ? `(${notes})` : ''}`
                    });
                }
            }

            window.showToast('تم تسجيل المعاملة بنجاح', 'success');
            render();
        });
    }

    /* ═══════════════════════════════════════════════════════════════════════
       3. طباعة كشف حساب مورد وعميل تفصيلي (PDF & Print)
       ═══════════════════════════════════════════════════════════════════════ */
    function printSupplierLedger(sup, processedTxs, almahabaBalance, cheriBalance, totalNetBalance) {
        let totalCredit = 0;
        let totalDebit = 0;

        const branchLabel = currentBranchFilter === 'all' 
            ? 'الموقف المالي العام (المحبة + بيت الشيري)' 
            : (currentBranchFilter === 'almahaba' ? 'معاملات محل المحبة فقط' : 'معاملات بيت الشيري فقط');

        const paymentMethods = {
            cash: 'كاش', visa: 'فيزا', instapay: 'إنستا باي', vf73: 'فودافون 73', vf88: 'فودافون 88', deferred: 'آجل', none: '-'
        };

        const typeLabels = {
            purchase: 'فاتورة مشتريات (دائن)',
            payment: 'سداد دفعة (مدين)',
            sales_to_supplier: 'مبيعات للطرف (مدين)',
            return: 'مرتجع بضاعة (مدين)'
        };

        processedTxs.forEach(t => {
            totalCredit += t.credit;
            totalDebit += t.debit;
        });

        const printHtml = `
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>كشف حساب - ${sup.name}</title>
            <style>
                @import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap');
                @page { size: A4 portrait; margin: 10mm; }
                * { box-sizing: border-box; }
                body { 
                    font-family: 'Cairo', Tahoma, sans-serif; 
                    margin: 0; 
                    padding: 0; 
                    color: #0f172a; 
                    background: #fff; 
                    font-size: 12px; 
                    direction: rtl; 
                    text-align: right;
                }
                .header { 
                    text-align: center; 
                    border-bottom: 2px solid #0f172a; 
                    padding-bottom: 10px; 
                    margin-bottom: 15px; 
                }
                .header h1 { margin: 0; font-size: 22px; color: #0f172a; }
                .header h2 { margin: 4px 0; font-size: 15px; color: #0d9488; }
                .meta { 
                    display: flex; 
                    justify-content: space-between; 
                    margin-top: 10px; 
                    font-weight: 600; 
                    font-size: 12px; 
                    background: #f8fafc;
                    padding: 8px 12px;
                    border-radius: 6px;
                    border: 1px solid #e2e8f0;
                }
                .balance-boxes {
                    display: flex;
                    gap: 10px;
                    margin: 15px 0;
                }
                .balance-box {
                    flex: 1;
                    border: 1px solid #cbd5e1;
                    border-radius: 6px;
                    padding: 10px;
                    text-align: center;
                    background: #f8fafc;
                }
                .balance-box.primary {
                    background: #f0fdfa;
                    border-color: #0d9488;
                }
                .balance-box.secondary {
                    background: #fff1f2;
                    border-color: #e11d48;
                }
                .balance-box.total {
                    background: #f1f5f9;
                    border-color: #6366f1;
                    border-width: 2px;
                }
                .balance-box span { font-size: 11px; color: #475569; font-weight: bold; }
                .balance-box strong { display: block; font-size: 16px; margin: 4px 0; }
                .balance-box small { font-size: 10px; font-weight: bold; }
                table { width: 100%; border-collapse: collapse; margin-top: 10px; table-layout: fixed; }
                th, td { border: 1px solid #cbd5e1; padding: 6px; text-align: right; word-wrap: break-word; font-size: 11px; }
                th { background-color: #f1f5f9; font-weight: 700; color: #0f172a; }
                tr:nth-child(even) { background-color: #f8fafc; }
                .badge { padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: bold; display: inline-block; }
                .badge-cheri { background: #fee2e2; color: #b91c1c; }
                .badge-almahaba { background: #ccfbf1; color: #0f766e; }
                .footer { margin-top: 30px; display: flex; justify-content: space-between; font-weight: bold; padding: 0 20px; font-size: 12px; }
            </style>
        </head>
        <body>
            <div class="header">
                <h1>شركة المحبة لقطع الغيار & بيت الشيري</h1>
                <h2>كشف حساب تفصيلي موحد (${branchLabel})</h2>
                <div class="meta">
                    <div><strong>الطرف / الشريك:</strong> ${sup.name}</div>
                    <div><strong>رقم الهاتف:</strong> ${sup.phone || 'غير مسجل'}</div>
                    <div><strong>تاريخ الطباعة:</strong> ${new Date().toLocaleDateString('ar-EG')}</div>
                </div>
            </div>

            <!-- ملخص الأرصدة عبر المحلين -->
            <div class="balance-boxes">
                <div class="balance-box primary">
                    <span>🏪 حساب محل المحبة</span>
                    <strong style="color: ${almahabaBalance > 0 ? '#dc2626' : '#059669'};">
                        ${window.formatCurrency(Math.abs(almahabaBalance))}
                    </strong>
                    <small>${almahabaBalance > 0 ? '(مستحق له بالمحبة)' : (almahabaBalance < 0 ? '(مستحق لنا بالمحبة)' : '(خالص)')}</small>
                </div>
                <div class="balance-box secondary">
                    <span>🍒 حساب بيت الشيري</span>
                    <strong style="color: ${cheriBalance > 0 ? '#dc2626' : '#059669'};">
                        ${window.formatCurrency(Math.abs(cheriBalance))}
                    </strong>
                    <small>${cheriBalance > 0 ? '(مستحق له ببيت الشيري)' : (cheriBalance < 0 ? '(مستحق لنا ببيت الشيري)' : '(خالص)')}</small>
                </div>
                <div class="balance-box total">
                    <span>⚖️ صافي الحساب العام المجمع</span>
                    <strong style="color: ${totalNetBalance > 0 ? '#dc2626' : '#059669'}; font-size: 18px;">
                        ${window.formatCurrency(Math.abs(totalNetBalance))}
                    </strong>
                    <small>${totalNetBalance > 0 ? '(إجمالي مستحق له علينا)' : (totalNetBalance < 0 ? '(إجمالي مستحق لنا عليه)' : '(خالص تماماً)')}</small>
                </div>
            </div>

            <table>
                <thead>
                    <tr>
                        <th style="width: 12%;">التاريخ</th>
                        <th style="width: 15%;">المحل / الفرع</th>
                        <th style="width: 20%;">نوع الحركة</th>
                        <th style="width: 13%;">المرجع</th>
                        <th style="width: 13%; color:#059669;">مدين (-)</th>
                        <th style="width: 13%; color:#dc2626;">دائن (+)</th>
                        <th style="width: 14%;">الرصيد التراكمي</th>
                    </tr>
                </thead>
                <tbody>
                    ${processedTxs.map(t => `
                        <tr>
                            <td><strong>${t.date}</strong></td>
                            <td>
                                <span class="badge ${t.branch === 'cheri' ? 'badge-cheri' : 'badge-almahaba'}">
                                    ${t.branch === 'cheri' ? '🍒 بيت الشيري' : '🏪 المحبة'}
                                </span>
                            </td>
                            <td>${typeLabels[t.type] || t.type}</td>
                            <td>${t.invoiceNo || '-'}</td>
                            <td style="color:#059669; font-weight:bold;">${t.debit > 0 ? window.formatCurrency(t.debit) : '-'}</td>
                            <td style="color:#dc2626; font-weight:bold;">${t.credit > 0 ? window.formatCurrency(t.credit) : '-'}</td>
                            <td><strong>${window.formatCurrency(t.runningBalance)}</strong></td>
                        </tr>
                    `).join('')}
                </tbody>
                <tfoot>
                    <tr style="background:#e2e8f0; font-weight:bold;">
                        <td colspan="4" style="text-align:center;">الإجمالي الكلي للحركات المعروضة</td>
                        <td style="color:#059669;">${window.formatCurrency(totalDebit)}</td>
                        <td style="color:#dc2626;">${window.formatCurrency(totalCredit)}</td>
                        <td>${window.formatCurrency(processedTxs.length > 0 ? processedTxs[processedTxs.length - 1].runningBalance : 0)}</td>
                    </tr>
                </tfoot>
            </table>

            <div class="footer">
                <div>توقيع المحاسب: ....................</div>
                <div>توقيع الإدارة: ....................</div>
                <div>توقيع الطرف بالعلم: ....................</div>
            </div>

            <script>
                window.onload = function() {
                    window.print();
                };
            </script>
        </body>
        </html>
        `;

        const win = window.open('', '_blank', 'width=950,height=750');
        if (!win) {
            alert('يرجى السماح بالنوافذ المنبثقة (Popups) للطباعة.');
            return;
        }
        win.document.open();
        win.document.write(printHtml);
        win.document.close();
    }

    /* ═══════════════════════════════════════════════════════════════════════
       4. طباعة كشف أرصدة جميع الموردين والعملاء
       ═══════════════════════════════════════════════════════════════════════ */
    function printAllSuppliersStatement() {
        const suppliers = window.DB.getSuppliers();
        let totalAlmahabaDebt = 0;
        let totalCheriDebt = 0;
        let totalNetDebt = 0;

        const partnerData = suppliers.map((sup, idx) => {
            const bal = window.DB.getPartnerBalances(sup.id);
            if (bal.almahaba > 0) totalAlmahabaDebt += bal.almahaba;
            if (bal.cheri > 0) totalCheriDebt += bal.cheri;
            if (bal.total > 0) totalNetDebt += bal.total;

            return {
                idx: idx + 1,
                name: sup.name,
                phone: sup.phone || '-',
                almahaba: bal.almahaba,
                cheri: bal.cheri,
                total: bal.total
            };
        });

        partnerData.sort((a, b) => a.name.localeCompare(b.name, 'ar'));

        const printHtml = `
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>كشف أرصدة وحسابات جميع الموردين والعملاء</title>
            <style>
                @import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap');
                @page { size: A4 landscape; margin: 10mm; }
                * { box-sizing: border-box; }
                body { 
                    font-family: 'Cairo', Tahoma, sans-serif; 
                    margin: 0; 
                    padding: 0; 
                    color: #0f172a; 
                    background: #fff; 
                    font-size: 12px; 
                    direction: rtl; 
                    text-align: right;
                }
                .header { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 15px; }
                .header h1 { margin: 0; font-size: 22px; color: #0f172a; }
                .header h2 { margin: 4px 0; font-size: 15px; color: #0d9488; }
                .meta { display: flex; justify-content: space-between; margin-top: 10px; font-weight: bold; font-size: 12px; }
                .summary-container { display: flex; gap: 15px; margin: 15px 0; }
                .summary-card { flex: 1; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 15px; text-align: center; background: #f8fafc; }
                .summary-card span { font-size: 12px; color: #475569; font-weight: 600; }
                .summary-card strong { display: block; font-size: 16px; margin-top: 4px; }
                table { width: 100%; border-collapse: collapse; table-layout: fixed; margin-top: 10px; }
                th, td { border: 1px solid #cbd5e1; padding: 8px 6px; text-align: right; word-wrap: break-word; font-size: 12px; }
                th { background-color: #f1f5f9; font-weight: 700; color: #0f172a; }
                tr:nth-child(even) { background-color: #f8fafc; }
                .amount { font-weight: bold; }
                .footer { margin-top: 25px; display: flex; justify-content: space-between; font-weight: bold; padding: 0 20px; font-size: 12px; }
            </style>
        </head>
        <body>
            <div class="header">
                <h1>شركة المحبة لقطع الغيار & بيت الشيري</h1>
                <h2>كشف أرصدة وحسابات جميع الموردين والعملاء (الموقف الإجمالي للمحلين)</h2>
                <div class="meta">
                    <div><strong>إجمالي عدد الشركاء:</strong> ${suppliers.length} شريك</div>
                    <div><strong>تاريخ الاستخراج:</strong> ${new Date().toLocaleDateString('ar-EG')}</div>
                </div>
            </div>

            <div class="summary-container">
                <div class="summary-card" style="border-right: 4px solid #0d9488;">
                    <span>إجمالي ديون محل المحبة (مستحق علينا)</span>
                    <strong style="color: #0d9488;">${window.formatCurrency(totalAlmahabaDebt)}</strong>
                </div>
                <div class="summary-card" style="border-right: 4px solid #e11d48;">
                    <span>إجمالي ديون بيت الشيري (مستحق علينا)</span>
                    <strong style="color: #e11d48;">${window.formatCurrency(totalCheriDebt)}</strong>
                </div>
                <div class="summary-card" style="border-right: 4px solid #6366f1; background: #fdf2f8;">
                    <span>صافي الديون الإجمالية المطلوبة عبر المحلين</span>
                    <strong style="color: #dc2626; font-size: 18px;">${window.formatCurrency(totalNetDebt)}</strong>
                </div>
            </div>

            <table>
                <thead>
                    <tr>
                        <th style="width: 5%;">#</th>
                        <th style="width: 25%;">اسم المورد / العميل</th>
                        <th style="width: 15%;">رقم الهاتف</th>
                        <th style="width: 18%; color: #0d9488;">🏪 رصيد محل المحبة</th>
                        <th style="width: 18%; color: #e11d48;">🍒 رصيد بيت الشيري</th>
                        <th style="width: 19%; color: #0f172a;">⚖️ صافي الرصيد العام</th>
                    </tr>
                </thead>
                <tbody>
                    ${partnerData.map(p => `
                        <tr>
                            <td>${p.idx}</td>
                            <td><strong>${p.name}</strong></td>
                            <td>${p.phone}</td>
                            <td class="amount" style="color: ${p.almahaba > 0 ? '#dc2626' : (p.almahaba < 0 ? '#059669' : '#64748b')};">
                                ${window.formatCurrency(Math.abs(p.almahaba))}
                                <small>${p.almahaba > 0 ? '(له)' : (p.almahaba < 0 ? '(عليه)' : '(خالص)')}</small>
                            </td>
                            <td class="amount" style="color: ${p.cheri > 0 ? '#dc2626' : (p.cheri < 0 ? '#059669' : '#64748b')};">
                                ${window.formatCurrency(Math.abs(p.cheri))}
                                <small>${p.cheri > 0 ? '(له)' : (p.cheri < 0 ? '(عليه)' : '(خالص)')}</small>
                            </td>
                            <td class="amount" style="color: ${p.total > 0 ? '#dc2626' : (p.total < 0 ? '#059669' : '#64748b')}; font-size: 13px;">
                                ${window.formatCurrency(Math.abs(p.total))}
                                <small>${p.total > 0 ? '(إجمالي له)' : (p.total < 0 ? '(إجمالي عليه)' : '(خالص)')}</small>
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
                <tfoot>
                    <tr style="background:#e2e8f0; font-weight:bold;">
                        <td colspan="3" style="text-align:center;">إجمالي الديون المستحقة علينا</td>
                        <td style="color:#0d9488;">${window.formatCurrency(totalAlmahabaDebt)}</td>
                        <td style="color:#e11d48;">${window.formatCurrency(totalCheriDebt)}</td>
                        <td style="color:#dc2626; font-size:14px;">${window.formatCurrency(totalNetDebt)}</td>
                    </tr>
                </tfoot>
            </table>

            <div class="footer">
                <div>توقيع المحاسب: ....................</div>
                <div>توقيع المدير المالي: ....................</div>
                <div>اعتماد الإدارة: ....................</div>
            </div>

            <script>
                window.onload = function() {
                    window.print();
                };
            </script>
        </body>
        </html>
        `;

        const win = window.open('', '_blank', 'width=1100,height=800');
        if (!win) {
            alert('يرجى السماح بالنوافذ المنبثقة (Popups) للطباعة.');
            return;
        }
        win.document.open();
        win.document.write(printHtml);
        win.document.close();
    }

    function readFileAsDataURL(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.onerror = (e) => reject(e);
            reader.readAsDataURL(file);
        });
    }

    return {
        init,
        render,
        printAllSuppliersStatement
    };
})();
