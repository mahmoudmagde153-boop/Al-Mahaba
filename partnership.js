/* ╔══════════════════════════════════════════════════════════════════════════════╗
   ║  شراكة فرع بيت الشيري (50% أبانوب / 50% محل المحبة)                       ║
   ║  Beit El-Chery 50/50 Partnership Accounting & Settlement Module             ║
   ╚══════════════════════════════════════════════════════════════════════════════╝ */

window.Partnership = (function () {
    'use strict';

    const STORAGE_KEY = 'cheri_partner_txs';

    function fmt(n) {
        const val = parseFloat(n) || 0;
        return val.toLocaleString('ar-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ج.م';
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function getPartnerTxs() {
        if (!window.DB) return [];
        const list = window.DB.get(STORAGE_KEY) || [];
        return Array.isArray(list) ? list : [];
    }

    function savePartnerTxs(list) {
        if (!window.DB) return;
        window.DB.set(STORAGE_KEY, list);
    }

    function addPartnerTx(tx) {
        const list = getPartnerTxs();
        const entry = {
            id: 'ptx_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
            date: tx.date || new Date().toISOString().slice(0, 10),
            partner: tx.partner === 'almahaba' ? 'almahaba' : 'abanoub',
            kind: tx.kind === 'capital_in' ? 'capital_in' : 'withdrawal',
            amount: Math.round((parseFloat(tx.amount) || 0) * 100) / 100,
            notes: (tx.notes || '').trim(),
            createdAt: new Date().toISOString()
        };
        list.push(entry);
        savePartnerTxs(list);
        if (window.DB && window.DB._upsertRow) {
            window.DB._upsertRow(STORAGE_KEY, entry.id, entry);
        }
        return entry;
    }

    function deletePartnerTx(id) {
        const list = getPartnerTxs().filter(t => String(t.id) !== String(id));
        savePartnerTxs(list);
        if (window.DB && window.DB._deleteRow) {
            window.DB._deleteRow(STORAGE_KEY, id);
        }
    }

    /**
     * حساب ملخص الشراكة الكامل لفرع بيت الشيري (50% أبانوب / 50% محل المحبة)
     */
    function calculateSummary() {
        const inv = window.DB ? window.DB.getInvestmentSummary('cheri') : {};
        const trTxs = (window.DB ? window.DB.getTreasuryTxs() : []).filter(t => (t.branch || 'almahaba') === 'cheri');
        const supTxs = (window.DB ? window.DB.getSupplierTxs() : []).filter(t => (t.branch || 'almahaba') === 'cheri');
        const suppliers = window.DB ? window.DB.getSuppliers() : [];
        const partnerTxs = getPartnerTxs();

        // تفصيل المصروفات العمومية بالبند
        const expenseByCategory = {};
        let abanoubSalaryPaid = 0;
        trTxs.forEach(t => {
            if (t.type === 'expense' || (t.type === 'out' && t.category === 'مصروفات')) {
                const cat = t.category || 'مصروفات عمومية';
                const amt = parseFloat(t.amount) || 0;
                expenseByCategory[cat] = (expenseByCategory[cat] || 0) + amt;
                const notes = t.notes || '';
                if (cat === 'مرتبات' && (notes.includes('ابانوب') || notes.includes('أبانوب') || (!notes.includes('حلاوه') && !notes.includes('فاطمه') && !notes.includes('شوقي')))) {
                    abanoubSalaryPaid += amt;
                }
            }
        });

        // تفصيل أرصدة موردي الشيري
        let totalPurchases = 0;
        let totalPayments = 0;
        let totalCredits = 0;
        let owedToSuppliers = 0;
        let advanceAtSuppliers = 0;
        const supBalanceMap = {};

        supTxs.forEach(t => {
            const sid = String(t.supplierId);
            if (!supBalanceMap[sid]) supBalanceMap[sid] = { purchases: 0, payments: 0, credits: 0 };
            const amt = parseFloat(t.amount) || 0;
            const tp = String(t.type || '').toLowerCase();
            if (tp === 'purchase' || tp === 'debit' || tp === 'فاتورة شراء') {
                supBalanceMap[sid].purchases += amt;
                totalPurchases += amt;
            } else if (tp === 'payment' || tp === 'credit' || tp === 'سداد') {
                supBalanceMap[sid].payments += amt;
                totalPayments += amt;
            } else if (tp === 'return' || tp === 'مرتجع' || tp === 'sales_to_supplier') {
                supBalanceMap[sid].credits += amt;
                totalCredits += amt;
            }
        });

        const supDetails = [];
        Object.keys(supBalanceMap).forEach(sid => {
            const rec = supBalanceMap[sid];
            const bal = Math.round((rec.purchases - rec.payments - rec.credits) * 100) / 100;
            if (bal > 0.005) owedToSuppliers += bal;
            else if (bal < -0.005) advanceAtSuppliers += Math.abs(bal);
            if (Math.abs(bal) > 0.005) {
                const supObj = suppliers.find(s => String(s.id) === sid);
                supDetails.push({
                    id: sid,
                    name: supObj ? supObj.name : sid,
                    purchases: rec.purchases,
                    payments: rec.payments + rec.credits,
                    balance: bal
                });
            }
        });
        supDetails.sort((a, b) => b.balance - a.balance);

        // حركات الشركاء (ضخ رأس مال / مسحوبات)
        let abanoubCapitalIn = 0;
        let abanoubWithdrawals = 0;
        let mahabaCapitalIn = 0;
        let mahabaWithdrawals = 0;

        partnerTxs.forEach(pt => {
            const a = parseFloat(pt.amount) || 0;
            if (pt.partner === 'abanoub') {
                if (pt.kind === 'capital_in') abanoubCapitalIn += a;
                else abanoubWithdrawals += a;
            } else {
                if (pt.kind === 'capital_in') mahabaCapitalIn += a;
                else mahabaWithdrawals += a;
            }
        });

        const stockCost = parseFloat(inv.totalStockCost) || 0;
        const baseCash = parseFloat(inv.cashLiquidity) || 0;
        // السيولة النقدية الفعلية في صندوق المحل تشمل ضخ الشركاء النقدي ناقص مسحوباتهم النقدية
        const adjustedCash = baseCash + (abanoubCapitalIn + mahabaCapitalIn) - (abanoubWithdrawals + mahabaWithdrawals);
        const netSupDebt = Math.round((totalPurchases - totalPayments - totalCredits) * 100) / 100; // owedToSuppliers - advanceAtSuppliers
        const netProfit = parseFloat(inv.netProfit) || 0;

        // صافي قيمة الشراكة الحالي (بدون احتساب رأس المال المضاف مرتين):
        // إجمالي صافي الأصول = بضاعة المخزن + السيولة قبل حركات الشركاء (أو بالأحرى السيولة الفعلية + المسحوبات المسجلة) - مديونية الموردين
        // القاعدة المحاسبية الدقيقة للشركاء:
        // صافي ثروة النشاط الناتجة قبل تسوية الشركاء = (بضاعة المخزن + السيولة التشغيلية baseCash - صافي مديونية الموردين netSupDebt)
        // يضاف إليها صافي المساهمات الرأسمالية، أو نقسّم صافي الثروة 50/50 ونعوض كل شريك عما دفعه من جيبه (+) ونخصم ما سحبه (-).
        // وبشكل أدق محاسبياً:
        // حقوق الشريك = (رأس ماله المدفوع capitalIn - مسحوباته withdrawals) + 50% × (صافي أصول النشاط المتبقية بعد رد رؤوس الأموال أو صافي قيمة النشاط الكلية)
        // المعادلة الموحدة عندما تُسجل جميع رؤوس الأموال المدفوعة في سجل الشركاء:
        // إجمالي الموجودات الصافية الآن = stockCost + adjustedCash - netSupDebt
        // الأرباح/القيمة الصافية القابلة للتوزيع بالتساوي = إجمالي الموجودات الصافية - (abanoubNetContrib + mahabaNetContrib) + (abanoubWithdrawals + mahabaWithdrawals)...
        // أبسط رياضياً بدون أي لبس:
        // 1) إجمالي الأصول الصافية للفرع حالياً (Before partner injections/withdrawals adjustments):
        //    totalEquityCurrent = stockCost + adjustedCash - netSupDebt
        // 2) فرق المساهمات بين الشريكين:
        //    ليكن NetPool = totalEquityCurrent - (abanoubCapitalIn - abanoubWithdrawals) - (mahabaCapitalIn - mahabaWithdrawals)
        //                = stockCost + baseCash - netSupDebt  (ثابت لا يتأثر بإيداع أو سحب، لأنه يمثل صافي ناتج المحل الفعلي!)
        //    إذن حصة كل شريك النهائية (ليه كام / عليه كام):
        //      أبانوب = (NetPool * 0.5) + abanoubCapitalIn - abanoubWithdrawals
        //      محل المحبة = (NetPool * 0.5) + mahabaCapitalIn - mahabaWithdrawals
        //    لاحظ أن مجموع (أبانوب + محل المحبة) = NetPool + (abanoubCapitalIn - abanoubWithdrawals) + (mahabaCapitalIn - mahabaWithdrawals) = totalEquityCurrent بالظبط!
        const operatingEquity = stockCost + baseCash - netSupDebt;
        const shareHalfEquity = operatingEquity * 0.5;
        const abanoubNetEntitlement = shareHalfEquity + abanoubCapitalIn - abanoubWithdrawals;
        const mahabaNetEntitlement = shareHalfEquity + mahabaCapitalIn - mahabaWithdrawals;
        const totalEquityCurrent = stockCost + adjustedCash - netSupDebt;

        return {
            inv,
            stockCost,
            baseCash,
            adjustedCash,
            totalPurchases,
            totalPayments,
            owedToSuppliers,
            advanceAtSuppliers,
            netSupDebt,
            supDetails,
            expenseByCategory,
            abanoubSalaryPaid,
            netProfit,
            profitShareHalf: netProfit * 0.5,
            operatingEquity,
            shareHalfEquity,
            totalEquityCurrent,
            abanoubCapitalIn,
            abanoubWithdrawals,
            mahabaCapitalIn,
            mahabaWithdrawals,
            abanoubNetEntitlement,
            mahabaNetEntitlement,
            partnerTxs
        };
    }

    function init() {
        render();
    }

    function render() {
        const container = document.getElementById('page-partnership');
        if (!container) return;

        const d = calculateSummary();
        const catRows = Object.entries(d.expenseByCategory)
            .sort((a, b) => b[1] - a[1])
            .map(([cat, val]) => `
                <tr>
                    <td><strong>${escapeHtml(cat)}</strong></td>
                    <td style="text-align:left; font-weight:bold; color:#dc2626;">${fmt(val)}</td>
                </tr>
            `).join('');

        const supRows = d.supDetails.map(s => {
            const isAdvance = s.balance < 0;
            return `
                <tr>
                    <td><strong>${escapeHtml(s.name)}</strong></td>
                    <td>${fmt(s.purchases)}</td>
                    <td>${fmt(s.payments)}</td>
                    <td style="font-weight:bold; color:${isAdvance ? '#059669' : '#dc2626'};">
                        ${isAdvance ? `لنا عنده ${fmt(Math.abs(s.balance))}` : `علينا له ${fmt(s.balance)}`}
                    </td>
                </tr>
            `;
        }).join('');

        const txRows = [...d.partnerTxs]
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
            .map(tx => {
                const isAbanoub = tx.partner === 'abanoub';
                const isCap = tx.kind === 'capital_in';
                return `
                    <tr>
                        <td>${escapeHtml(tx.date)}</td>
                        <td>
                            <span style="padding:3px 8px; border-radius:6px; font-weight:bold; font-size:0.85rem; background:${isAbanoub ? '#dbeafe' : '#fef3c7'}; color:${isAbanoub ? '#1d4ed8' : '#b45309'};">
                                ${isAbanoub ? '👤 أبانوب (50%)' : '🏪 محل المحبة (50%)'}
                            </span>
                        </td>
                        <td>
                            <span style="color:${isCap ? '#059669' : '#dc2626'}; font-weight:bold;">
                                ${isCap ? '➕ توريد / دفع رأس مال (له)' : '➖ مسحوبات / سحب نقدي (عليه)'}
                            </span>
                        </td>
                        <td style="font-weight:bold;">${fmt(tx.amount)}</td>
                        <td>${escapeHtml(tx.notes || '-')}</td>
                        <td>
                            <button class="btn btn-danger btn-sm" onclick="window.Partnership.handleDeleteTx('${escapeHtml(tx.id)}')">🗑️</button>
                        </td>
                    </tr>
                `;
            }).join('');

        const renderPartnerStatusBadge = (val) => {
            if (val > 0.01) return `<span style="color:#047857; background:#d1fae5; padding:4px 10px; border-radius:8px; font-weight:bold;">✅ ليه (صافي مستحق): ${fmt(val)}</span>`;
            if (val < -0.01) return `<span style="color:#b91c1c; background:#fee2e2; padding:4px 10px; border-radius:8px; font-weight:bold;">⚠️ عليه (مدين للشراكة): ${fmt(Math.abs(val))}</span>`;
            return `<span style="color:#475569; background:#e2e8f0; padding:4px 10px; border-radius:8px; font-weight:bold;">⚖️ خالص (0 ج.م)</span>`;
        };

        // صافي الفرق لو تمت مقاصة مباشرة بين الشريكين على الأساس التشغيلي
        const totalPartnersContrib = d.abanoubCapitalIn + d.mahabaCapitalIn;
        const diffBetweenPartners = Math.abs(d.abanoubNetEntitlement - d.mahabaNetEntitlement);

        container.innerHTML = `
            <div class="page-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:20px;">
                <div>
                    <h2 style="margin:0; display:flex; align-items:center; gap:10px;">
                        <span>🤝 تسوية وحساب شراكة بيت الشيري (50% أبانوب / 50% محل المحبة)</span>
                    </h2>
                    <p style="margin:4px 0 0; color:var(--text-muted, #64748b); font-size:0.9rem;">
                        حساب مستقل 100% لبيانات فرع بيت الشيري فقط (المخزن + المبيعات + المشتريات + السدادات + المصروفات التفصيلية)
                    </p>
                </div>
                <div style="display:flex; gap:10px; flex-wrap:wrap;">
                    <button class="btn btn-primary" onclick="window.Partnership.openTxModal()">➕ تسجيل توريد / مسحوبات شريك</button>
                    <button class="btn btn-secondary" onclick="window.Partnership.printReport()">🖨️ طباعة كشف الشراكة</button>
                </div>
            </div>

            <!-- البطاقات الرئيسية للشريكين: كل واحد ليه كام وعليه كام -->
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:18px; margin-bottom:22px;">
                <div class="card" style="border-top:5px solid #2563eb; background:linear-gradient(135deg, rgba(37,99,235,0.06), rgba(37,99,235,0.01)); padding:20px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
                        <h3 style="margin:0; color:#1e40af;">👤 الشريك الأول: أبانوب (50%)</h3>
                        <span style="background:#2563eb; color:#fff; padding:3px 10px; border-radius:20px; font-size:0.82rem; font-weight:bold;">النسبة: 50%</span>
                    </div>
                    <div style="display:grid; gap:8px; font-size:0.95rem; margin-bottom:14px;">
                        <div style="display:flex; justify-content:space-between;">
                            <span>50% من صافي قيمة أصول الشراكة:</span>
                            <strong>${fmt(d.shareHalfEquity)}</strong>
                        </div>
                        <div style="display:flex; justify-content:space-between;">
                            <span>50% من صافي الربح التشغيلي للفترة:</span>
                            <strong style="color:${d.profitShareHalf >= 0 ? '#059669' : '#dc2626'};">${fmt(d.profitShareHalf)}</strong>
                        </div>
                        <div style="display:flex; justify-content:space-between;">
                            <span>➕ مبالغ ضخّها / دفعها أبانوب من جيبه (له):</span>
                            <strong style="color:#059669;">${fmt(d.abanoubCapitalIn)}</strong>
                        </div>
                        <div style="display:flex; justify-content:space-between;">
                            <span>➖ مسحوبات أبانوب المسجلة (عليه):</span>
                            <strong style="color:#dc2626;">${fmt(d.abanoubWithdrawals)}</strong>
                        </div>
                    </div>
                    <div style="padding-top:12px; border-top:1px dashed #cbd5e1; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <span style="font-weight:bold;">الخلاصة لأبانوب:</span>
                        ${renderPartnerStatusBadge(d.abanoubNetEntitlement)}
                    </div>
                    <div style="margin-top:10px; font-size:0.8rem; color:#475569; background:rgba(255,255,255,0.6); padding:8px; border-radius:6px;">
                        ℹ️ ملحوظة: مرتبات أبانوب المصروفة من المحل (${fmt(d.abanoubSalaryPaid)}) مخصومة بالفعل ضمن بند المصروفات العمومية كأجر إدارة قبل حساب الأرباح والسيولة.
                    </div>
                </div>

                <div class="card" style="border-top:5px solid #d97706; background:linear-gradient(135deg, rgba(217,119,6,0.07), rgba(217,119,6,0.01)); padding:20px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
                        <h3 style="margin:0; color:#b45309;">🏪 الشريك الثاني: محل المحبة (50%)</h3>
                        <span style="background:#d97706; color:#fff; padding:3px 10px; border-radius:20px; font-size:0.82rem; font-weight:bold;">النسبة: 50%</span>
                    </div>
                    <div style="display:grid; gap:8px; font-size:0.95rem; margin-bottom:14px;">
                        <div style="display:flex; justify-content:space-between;">
                            <span>50% من صافي قيمة أصول الشراكة:</span>
                            <strong>${fmt(d.shareHalfEquity)}</strong>
                        </div>
                        <div style="display:flex; justify-content:space-between;">
                            <span>50% من صافي الربح التشغيلي للفترة:</span>
                            <strong style="color:${d.profitShareHalf >= 0 ? '#059669' : '#dc2626'};">${fmt(d.profitShareHalf)}</strong>
                        </div>
                        <div style="display:flex; justify-content:space-between;">
                            <span>➕ مبالغ / بضاعة ضخّها محل المحبة (له):</span>
                            <strong style="color:#059669;">${fmt(d.mahabaCapitalIn)}</strong>
                        </div>
                        <div style="display:flex; justify-content:space-between;">
                            <span>➖ مسحوبات محل المحبة المسجلة (عليه):</span>
                            <strong style="color:#dc2626;">${fmt(d.mahabaWithdrawals)}</strong>
                        </div>
                    </div>
                    <div style="padding-top:12px; border-top:1px dashed #cbd5e1; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <span style="font-weight:bold;">الخلاصة لمحل المحبة:</span>
                        ${renderPartnerStatusBadge(d.mahabaNetEntitlement)}
                    </div>
                    <div style="margin-top:10px; font-size:0.8rem; color:#475569; background:rgba(255,255,255,0.6); padding:8px; border-radius:6px;">
                        💡 لو محل المحبة دفع رأس المال التأسيسي أو بضاعة البداية، سجّله من زر "تسجيل توريد شريك" أعلى الصفحة وسيظهر فرق "ليه كام وعليه كام" تلقائياً.
                    </div>
                </div>
            </div>

            <!-- شريط الموقف المالي الإجمالي لفرع بيت الشيري -->
            <div class="card" style="padding:20px; margin-bottom:22px;">
                <h3 style="margin-top:0; margin-bottom:15px;">📊 المركز المالي لبيت الشيري الأساس في الحساب (100%)</h3>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(190px, 1fr)); gap:12px;">
                    <div style="padding:14px; border-radius:10px; background:var(--bg-hover, #f8fafc); border:1px solid #e2e8f0;">
                        <div style="font-size:0.82rem; color:#64748b;">📦 بضاعة المخزن الحالي (بسعر التكلفة)</div>
                        <div style="font-size:1.2rem; font-weight:bold; color:#0f172a; margin-top:4px;">${fmt(d.stockCost)}</div>
                        <div style="font-size:0.78rem; color:#64748b; margin-top:2px;">قيمة البيع: ${fmt(d.inv.totalSellValue)}</div>
                    </div>
                    <div style="padding:14px; border-radius:10px; background:var(--bg-hover, #f8fafc); border:1px solid #e2e8f0;">
                        <div style="font-size:0.82rem; color:#64748b;">💵 صافي السيولة النقدية (الخزنة)</div>
                        <div style="font-size:1.2rem; font-weight:bold; color:${d.adjustedCash >= 0 ? '#059669' : '#dc2626'}; margin-top:4px;">${fmt(d.adjustedCash)}</div>
                        <div style="font-size:0.78rem; color:#64748b; margin-top:2px;">تشغيلي: ${fmt(d.baseCash)}</div>
                    </div>
                    <div style="padding:14px; border-radius:10px; background:var(--bg-hover, #f8fafc); border:1px solid #e2e8f0;">
                        <div style="font-size:0.82rem; color:#64748b;">🚚 صافي مديونية الموردين المتبقية</div>
                        <div style="font-size:1.2rem; font-weight:bold; color:#dc2626; margin-top:4px;">${fmt(d.netSupDebt)}</div>
                        <div style="font-size:0.78rem; color:#64748b; margin-top:2px;">علينا ${fmt(d.owedToSuppliers)} | لنا ${fmt(d.advanceAtSuppliers)}</div>
                    </div>
                    <div style="padding:14px; border-radius:10px; background:#ecfdf5; border:1px solid #6ee7b7;">
                        <div style="font-size:0.82rem; color:#065f46;">🏛️ صافي قيمة أصول الشراكة (100%)</div>
                        <div style="font-size:1.25rem; font-weight:bold; color:#047857; margin-top:4px;">${fmt(d.totalEquityCurrent)}</div>
                        <div style="font-size:0.78rem; color:#065f46; margin-top:2px;">المخزن + السيولة − الموردين</div>
                    </div>
                    <div style="padding:14px; border-radius:10px; background:var(--bg-hover, #f8fafc); border:1px solid #e2e8f0;">
                        <div style="font-size:0.82rem; color:#64748b;">📈 صافي الربح التشغيلي للفترة</div>
                        <div style="font-size:1.2rem; font-weight:bold; color:${d.netProfit >= 0 ? '#059669' : '#dc2626'}; margin-top:4px;">${fmt(d.netProfit)}</div>
                        <div style="font-size:0.78rem; color:#64748b; margin-top:2px;">بعد خصم مصروفات ${fmt(d.inv.expensesTotal)}</div>
                    </div>
                </div>
                ${totalPartnersContrib > 0 ? `
                <div style="margin-top:14px; padding:12px 15px; border-radius:8px; background:#eff6ff; border:1px solid #bfdbfe; color:#1e3a8a; font-size:0.9rem;">
                    ⚖️ <strong>ملخص الفارق بين الشريكين:</strong> حصة أبانوب (${fmt(d.abanoubNetEntitlement)}) مقابل حصة محل المحبة (${fmt(d.mahabaNetEntitlement)}) — الفرق بين الرصيدين: <strong>${fmt(diffBetweenPartners)}</strong>.
                </div>` : ''}
            </div>

            <!-- جدولين متجاورين: المصروفات التفصيلية + أرصدة الموردين المتبقية -->
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(340px, 1fr)); gap:18px; margin-bottom:22px;">
                <div class="card" style="padding:18px;">
                    <h3 style="margin-top:0; margin-bottom:12px;">🧾 بنود المصروفات العمومية (إجمالي: ${fmt(d.inv.expensesTotal)})</h3>
                    <div class="table-responsive">
                        <table class="data-table">
                            <thead>
                                <tr><th>البند</th><th style="text-align:left;">الإجمالي</th></tr>
                            </thead>
                            <tbody>${catRows || '<tr><td colspan="2" style="text-align:center;">لا توجد مصروفات</td></tr>'}</tbody>
                        </table>
                    </div>
                </div>

                <div class="card" style="padding:18px;">
                    <h3 style="margin-top:0; margin-bottom:12px;">🚚 الموردين أصحاب الأرصدة المتبقية (بيت الشيري)</h3>
                    <div class="table-responsive">
                        <table class="data-table">
                            <thead>
                                <tr><th>المورد</th><th>مشتريات</th><th>مدفوع</th><th>المتبقي</th></tr>
                            </thead>
                            <tbody>${supRows || '<tr><td colspan="4" style="text-align:center;">كل الموردين خالصين</td></tr>'}</tbody>
                        </table>
                    </div>
                </div>
            </div>

            <!-- سجل حركات الشركاء (رأس المال والمسحوبات) -->
            <div class="card" style="padding:18px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
                    <h3 style="margin:0;">📒 سجل توريدات ومسحوبات الشركاء (رأس المال التأسيسي / الدفعات الخاصة)</h3>
                    <button class="btn btn-primary btn-sm" onclick="window.Partnership.openTxModal()">➕ إضافة حركة شريك</button>
                </div>
                <div class="table-responsive">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>التاريخ</th>
                                <th>الشريك</th>
                                <th>نوع الحركة</th>
                                <th>المبلغ</th>
                                <th>البيان / الملاحظات</th>
                                <th>حذف</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${txRows || '<tr><td colspan="6" style="text-align:center; color:#64748b; padding:18px;">لم يتم تسجيل دفعات رأس مال أو مسحوبات خاصة للشركاء بعد — افتراضياً كل شريك له 50% متساوية من صافي أصول المحل وأرباحه.</td></tr>'}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    function openTxModal() {
        const modal = document.getElementById('modal');
        const body = document.getElementById('modalBody');
        const title = document.getElementById('modalTitle');
        if (!modal || !body) return;

        if (title) title.textContent = '🤝 تسجيل حركة شريك (بيت الشيري)';
        const today = new Date().toISOString().slice(0, 10);

        body.innerHTML = `
            <form id="partnerTxForm" style="display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden;">
                <div style="flex:1;overflow-y:auto;padding-bottom:10px;">
                    <div class="form-group" style="margin-bottom:14px;">
                        <label>الشريك</label>
                        <select id="ptPartner" class="input-field" required style="width:100%;padding:9px;font-weight:bold;">
                            <option value="almahaba">🏪 محل المحبة (50%)</option>
                            <option value="abanoub">👤 أبانوب (50%)</option>
                        </select>
                    </div>
                    <div class="form-group" style="margin-bottom:14px;">
                        <label>نوع الحركة</label>
                        <select id="ptKind" class="input-field" required style="width:100%;padding:9px;font-weight:bold;">
                            <option value="capital_in">➕ توريد / رأس مال / بضاعة دفعها للمحل (يزيد حقه - له)</option>
                            <option value="withdrawal">➖ مسحوبات نقدية أو بضاعة أخذها (يخصم منه - عليه)</option>
                        </select>
                    </div>
                    <div class="form-group" style="margin-bottom:14px;">
                        <label>المبلغ (ج.م)</label>
                        <input type="number" id="ptAmount" class="input-field" step="0.01" min="0.01" required placeholder="مثال: 200000" style="width:100%;padding:9px;font-weight:bold;">
                    </div>
                    <div class="form-group" style="margin-bottom:14px;">
                        <label>التاريخ</label>
                        <input type="date" id="ptDate" class="input-field" required value="${today}" style="width:100%;padding:9px;">
                    </div>
                    <div class="form-group" style="margin-bottom:10px;">
                        <label>البيان / الملاحظات</label>
                        <input type="text" id="ptNotes" class="input-field" placeholder="مثال: رأس مال افتتاحي، بضاعة محولة، سحب من الأرباح..." style="width:100%;padding:9px;">
                    </div>
                </div>
                <div style="display:flex;gap:10px;padding-top:12px;border-top:1px solid var(--border-color,#e2e8f0);">
                    <button type="submit" class="btn btn-primary" style="flex:1;">💾 حفظ الحركة</button>
                    <button type="button" class="btn btn-secondary" onclick="document.getElementById('modal').classList.remove('active')">إلغاء</button>
                </div>
            </form>
        `;

        modal.classList.add('active');
        const form = document.getElementById('partnerTxForm');
        form.onsubmit = function (e) {
            e.preventDefault();
            addPartnerTx({
                partner: document.getElementById('ptPartner').value,
                kind: document.getElementById('ptKind').value,
                amount: document.getElementById('ptAmount').value,
                date: document.getElementById('ptDate').value,
                notes: document.getElementById('ptNotes').value
            });
            modal.classList.remove('active');
            if (window.showToast) window.showToast('تم حفظ حركة الشريك وتحديث حساب التسوية ✅', 'success');
            render();
        };
    }

    function handleDeleteTx(id) {
        if (!confirm('هل تريد حذف حركة الشريك هذه؟')) return;
        deletePartnerTx(id);
        if (window.showToast) window.showToast('تم حذف الحركة', 'info');
        render();
    }

    function printReport() {
        const d = calculateSummary();
        const w = window.open('', '_blank', 'width=950,height=700');
        if (!w) return;
        w.document.write(`<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<title>كشف تسوية شراكة بيت الشيري (50% / 50%)</title>
<style>
body { font-family: 'Cairo', 'Segoe UI', Tahoma, sans-serif; padding: 24px; color: #0f172a; }
h1, h2, h3 { margin: 0 0 10px; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 16px 0; }
.box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; }
table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13px; }
th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: right; }
th { background: #f1f5f9; }
@media print { button { display: none; } }
</style>
</head>
<body>
<h2>🤝 كشف تسوية وحساب شراكة بيت الشيري (50% أبانوب / 50% محل المحبة)</h2>
<p>تاريخ الطباعة: ${new Date().toLocaleDateString('ar-EG')}</p>

<div class="grid">
    <div class="box">
        <h3>👤 أبانوب (50%)</h3>
        <p>50% من صافي أصول الشراكة: <strong>${fmt(d.shareHalfEquity)}</strong></p>
        <p>50% من صافي الربح التشغيلي: <strong>${fmt(d.profitShareHalf)}</strong></p>
        <p>مبالغ ضخّها (له): <strong>${fmt(d.abanoubCapitalIn)}</strong></p>
        <p>مسحوبات مسجلة (عليه): <strong>${fmt(d.abanoubWithdrawals)}</strong></p>
        <p style="font-size:16px;"><strong>الصافي النهائي المستحق: ${fmt(d.abanoubNetEntitlement)}</strong></p>
    </div>
    <div class="box">
        <h3>🏪 محل المحبة (50%)</h3>
        <p>50% من صافي أصول الشراكة: <strong>${fmt(d.shareHalfEquity)}</strong></p>
        <p>50% من صافي الربح التشغيلي: <strong>${fmt(d.profitShareHalf)}</strong></p>
        <p>مبالغ ضخّها (له): <strong>${fmt(d.mahabaCapitalIn)}</strong></p>
        <p>مسحوبات مسجلة (عليه): <strong>${fmt(d.mahabaWithdrawals)}</strong></p>
        <p style="font-size:16px;"><strong>الصافي النهائي المستحق: ${fmt(d.mahabaNetEntitlement)}</strong></p>
    </div>
</div>

<h3>المركز المالي الكلي لبيت الشيري</h3>
<table>
<tr><th>البضاعة بالتكلفة</th><th>صافي السيولة بالخزنة</th><th>صافي الموردين المتبقي</th><th>صافي قيمة الشراكة (100%)</th><th>صافي الربح بعد المصروفات</th></tr>
<tr><td>${fmt(d.stockCost)}</td><td>${fmt(d.adjustedCash)}</td><td>${fmt(d.netSupDebt)}</td><td><strong>${fmt(d.totalEquityCurrent)}</strong></td><td>${fmt(d.netProfit)}</td></tr>
</table>

<h3 style="margin-top:18px;">أرصدة الموردين المتبقية</h3>
<table>
<tr><th>المورد</th><th>إجمالي المشتريات</th><th>إجمالي المدفوع</th><th>المتبقي</th></tr>
${d.supDetails.map(s => `<tr><td>${escapeHtml(s.name)}</td><td>${fmt(s.purchases)}</td><td>${fmt(s.payments)}</td><td>${s.balance < 0 ? 'لنا عنده ' + fmt(Math.abs(s.balance)) : fmt(s.balance)}</td></tr>`).join('')}
</table>
</body>
</html>`);
        w.document.close();
        setTimeout(() => w.print(), 300);
    }

    return {
        init,
        render,
        openTxModal,
        handleDeleteTx,
        printReport,
        calculateSummary
    };
})();
