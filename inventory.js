/**
 * ══════════════════════════════════════════════════════════════════════════════
 * إدارة المخزن ومعادلة الاستثمار والتحاليل الاحترافية للأصناف والشهور
 * Inventory, Investment Equation, ABC Analysis, Reorder & Monthly Analytics
 * ══════════════════════════════════════════════════════════════════════════════
 */

window.Inventory = {
    activeTab: 'monthly',
    searchQuery: '',
    displayLimit: 100,

    init() {
        this.render();
        if (window.PdfImporter) window.PdfImporter.updateBadges();
    },

    fmt(n) {
        const num = parseFloat(n) || 0;
        return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    },

    fmtInt(n) {
        const num = parseFloat(n) || 0;
        return Number.isInteger(num) ? num.toLocaleString('en-US') : num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    },

    esc(s) {
        return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    },

    _monthlyCache: Object.create(null),
    _monthlyCacheVersion: -1,

    getMonthlyStats(branch) {
        const ver = window.DB ? window.DB._dataVersion : -1;
        if (this._monthlyCacheVersion !== ver) {
            this._monthlyCache = Object.create(null);
            this._monthlyCacheVersion = ver;
        }
        const cacheKey = String(branch || 'all');
        if (this._monthlyCache[cacheKey]) {
            return this._monthlyCache[cacheKey];
        }
        const trTxs = (window.DB.getTreasuryTxs ? window.DB.getTreasuryTxs() : [])
            .filter(t => branch === 'all' || (t.branch || 'almahaba') === branch);
        const supTxs = (window.DB.getSupplierTxs ? window.DB.getSupplierTxs() : [])
            .filter(t => !t.historical && (branch === 'all' || (t.branch || 'almahaba') === branch));

        const monthly = {};
        const ensure = (m) => {
            if (!monthly[m]) monthly[m] = { month: m, sales: 0, returns: 0, purchases: 0, payments: 0, expenses: 0, salesCount: 0, purchaseDiscount: 0, _cheriCogs: 0, _cheriNet: 0, _mahabaNet: 0 };
            return monthly[m];
        };

        const mahabaHist = (branch === 'almahaba' || branch === 'all') ? (window.DB.get('mahaba_monthly_analytics') || []) : [];
        const hasMahabaCutoff = mahabaHist.length > 0;
        const MAHABA_CUTOFF = '2026-11-30';

        const cheriHist = (branch === 'cheri' || branch === 'all') ? (window.DB.get('cheri_monthly_analytics') || []) : [];
        const hasCheriCutoff = cheriHist.length > 0;
        const CHERI_CUTOFF = '2026-11-30';

        if (hasMahabaCutoff) {
            mahabaHist.forEach(mh => {
                const row = ensure(mh.month);
                const s = parseFloat(mh.sales) || 0;
                const r = parseFloat(mh.returns) || 0;
                row.sales += s;
                row.returns += r;
                row.purchases += parseFloat(mh.purchases) || 0;
                row.salesCount += parseInt(mh.salesCount || 0, 10);
                row.purchaseDiscount += parseFloat(mh.purchaseDiscount) || 0;
                row._mahabaNet += (s - r);
            });
        }
        if (hasCheriCutoff) {
            cheriHist.forEach(ch => {
                const row = ensure(ch.month);
                const s = parseFloat(ch.sales) || 0;
                const r = parseFloat(ch.returns) || 0;
                row.sales += s;
                row.returns += r;
                row.salesCount += parseInt(ch.salesCount || 0, 10);
                row.purchaseDiscount += parseFloat(ch.purchaseDiscount) || 0;
                row._cheriNet += (s - r);
                row._cheriCogs += parseFloat(ch.cogs) || 0;
            });
        }

        trTxs.forEach(t => {
            const m = (t.date || '').slice(0, 7);
            if (!m) return;
            const row = ensure(m);
            const a = parseFloat(t.amount) || 0;
            const b = t.branch || 'almahaba';
            const isBeforeCutoff =
                (hasMahabaCutoff && b === 'almahaba' && (t.date || '') <= MAHABA_CUTOFF) ||
                (hasCheriCutoff && b === 'cheri' && (t.date || '') <= CHERI_CUTOFF);
            if (t.type === 'sales' || t.type === 'in' || t.isSale) {
                if (isBeforeCutoff) return; // الشيتات هي المرجع الوحيد حتى تاريخ القطع
                row.sales += a;
                row.salesCount++;
                if (b === 'cheri') row._cheriNet += a;
                else row._mahabaNet += a;
            } else if (t.type === 'sales_return' || t.isReturn) {
                if (isBeforeCutoff) return;
                row.returns += a;
                if (b === 'cheri') row._cheriNet -= a;
                else row._mahabaNet -= a;
            } else if (t.type === 'expense' || t.type === 'employee_advance' || ((t.type === 'out' || t.type === 'cash_out') && t.category !== 'موردين' && t.category !== 'سداد مورد')) {
                row.expenses += a;
            }
        });

        supTxs.forEach(t => {
            if (t.historical) return;
            const m = (t.date || '').slice(0, 7);
            if (!m) return;
            const row = ensure(m);
            const a = parseFloat(t.amount) || 0;
            const b = t.branch || 'almahaba';
            const isBeforeCutoffSup =
                (hasMahabaCutoff && b === 'almahaba' && (t.date || '') <= MAHABA_CUTOFF) ||
                (hasCheriCutoff && b === 'cheri' && (t.date || '') <= CHERI_CUTOFF);
            if (t.type === 'purchase') {
                if (!(hasMahabaCutoff && b === 'almahaba' && (t.date || '') <= MAHABA_CUTOFF)) {
                    row.purchases += a;
                }
                if (!isBeforeCutoffSup && t.discount) {
                    row.purchaseDiscount += parseFloat(t.discount) || 0;
                }
            } else if (t.type === 'payment') {
                row.payments += a;
            }
        });

        const allCheriHist = window.DB.get('cheri_monthly_analytics') || [];
        const cheriHistCogsTot = allCheriHist.reduce((s, h) => s + (parseFloat(h.cogs) || 0), 0);
        const cheriHistNetTot = allCheriHist.reduce((s, h) => s + (parseFloat(h.sales) || 0) - (parseFloat(h.returns) || 0), 0);
        const fallbackMargin = (window.DB && window.DB.getGrossMarginRatio) ? window.DB.getGrossMarginRatio(branch) : 0.25;
        const cheriRatio = (cheriHistCogsTot > 0 && cheriHistNetTot > 0) ? (cheriHistCogsTot / cheriHistNetTot) : (1 - fallbackMargin);
        const mahabaMargin = (window.DB && window.DB.getGrossMarginRatio) ? window.DB.getGrossMarginRatio('almahaba') : fallbackMargin;

        const result = Object.values(monthly).map(r => {
            const cheriPartCogs = r._cheriCogs > 0 ? r._cheriCogs : Math.max(0, r._cheriNet) * cheriRatio;
            const mahabaPartCogs = Math.max(0, r._mahabaNet) * (1 - mahabaMargin);
            r.cogs = Math.round((cheriPartCogs + mahabaPartCogs) * 100) / 100;
            return r;
        }).sort((a, b) => a.month.localeCompare(b.month));
        this._monthlyCache[cacheKey] = result;
        return result;
    },

    calcItemProfit(it) {
        const rev = parseFloat(it.soldRevenue) || 0;
        const qtySold = parseFloat(it.soldQty) || 0;
        const cost = parseFloat(it.costPrice) || 0;
        const sell = parseFloat(it.sellPrice) || 0;
        if (it.isLabor) {
            return { rev, profit: rev, marginPct: 100 };
        }
        if (it.isImportPlaceholder || (cost === 0 && rev > 0)) {
            // هامش ربح 30% لبنود الاستيراد 1 و 2 و 3
            return { rev, profit: rev * 0.30, marginPct: 30 };
        }
        const profit = rev - (qtySold * cost);
        const marginPct = sell > 0 ? ((sell - cost) / sell) * 100 : (rev > 0 ? (profit / rev) * 100 : 0);
        return { rev, profit, marginPct };
    },

    getABCData(items) {
        const sold = items.filter(i => (i.soldRevenue || 0) > 0)
            .map(i => {
                const calc = this.calcItemProfit(i);
                return { ...i, rev: calc.rev, profit: calc.profit, marginPct: calc.marginPct };
            })
            .sort((a, b) => b.rev - a.rev);

        const totalRev = sold.reduce((s, x) => s + x.rev, 0);
        let cum = 0;
        return sold.map(x => {
            cum += x.rev;
            const share = totalRev > 0 ? (cum / totalRev) * 100 : 100;
            const abc = share <= 80 ? 'A' : (share <= 95 ? 'B' : 'C');
            return { ...x, abc, revShare: totalRev > 0 ? (x.rev / totalRev) * 100 : 0 };
        });
    },

    render() {
        const container = document.getElementById('page-inventory');
        if (!container) return;

        const branch = window.DB.getActiveStore ? window.DB.getActiveStore() : 'all';
        const branchName = window.DB.getStoreName ? window.DB.getStoreName(branch) : 'الكل';
        const inv = window.DB.getInvestmentSummary ? window.DB.getInvestmentSummary(branch) : {};
        const items = window.DB.getInventory ? window.DB.getInventory(branch) : [];

        const profitColor = (inv.netProfit || 0) >= 0 ? '#10b981' : '#ef4444';
        const netValColor = (inv.netBusinessValue || 0) >= 0 ? '#3b82f6' : '#ef4444';
        const stagnantCap = items.filter(i => (i.qty || 0) > 0 && (i.soldQty || 0) === 0)
            .reduce((s, i) => s + ((parseFloat(i.qty) || 0) * (parseFloat(i.costPrice) || 0)), 0);
        const reorderCount = items.filter(i => (i.soldQty || 0) >= 3 && (i.qty || 0) <= 2).length;

        container.innerHTML = `
            <div class="page-header" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:20px;">
                <div>
                    <h2 style="margin:0;font-size:1.35rem;">📦 المخزن والتحاليل الاستثمارية — <span style="color:var(--primary)">${this.esc(branchName)}</span></h2>
                    <p style="margin:4px 0 0;color:var(--text-muted);font-size:0.88rem;">معادلة الاستثمار، الأداء الشهري، تحليل ABC (باريتو 80/20)، وإعادة الطلب والأصناف الراكدة</p>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button class="btn btn-secondary" onclick="if(window.PdfImporter) PdfImporter.openModal('upload')" style="border:1px solid var(--primary);">
                        📄 رفع PDF مبيعات / مشتريات
                        <span class="pdf-pending-badge" style="display:none;background:#ef4444;color:#fff;border-radius:999px;padding:1px 7px;font-size:0.75rem;margin-right:4px;">0</span>
                    </button>
                    <button class="btn btn-warning" onclick="Inventory.printAnalyticsReport()">🖨️ طباعة تقرير التحاليل (PDF)</button>
                    <button class="btn btn-primary" onclick="Inventory.openItemModal()">➕ إضافة صنف جديد</button>
                </div>
            </div>

            <!-- بطاقات معادلة الاستثمار -->
            <div class="stats-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px;margin-bottom:16px;">
                <div class="stat-card" style="background:var(--bg-card);border:1px solid var(--border-color);border-radius:12px;padding:16px;border-right:4px solid #6366f1;">
                    <div style="font-size:0.85rem;color:var(--text-muted);">💰 تكلفة المخزن (رأس المال)</div>
                    <div style="font-size:1.45rem;font-weight:700;margin:6px 0;color:#6366f1;">${this.fmt(inv.totalStockCost)} <span style="font-size:0.8rem">ج.م</span></div>
                    <div style="font-size:0.8rem;color:var(--text-muted);">${this.fmtInt(inv.itemCount)} صنف | ${this.fmtInt(inv.totalUnits)} قطعة | بيع متوقع: ${this.fmt(inv.totalSellValue)}</div>
                </div>

                <div class="stat-card" style="background:var(--bg-card);border:1px solid var(--border-color);border-radius:12px;padding:16px;border-right:4px solid #0ea5e9;">
                    <div style="font-size:0.85rem;color:var(--text-muted);">📈 صافي المبيعات ومجمل الربح</div>
                    <div style="font-size:1.45rem;font-weight:700;margin:6px 0;color:#0ea5e9;">${this.fmt(inv.netSales)} <span style="font-size:0.8rem">ج.م</span></div>
                    <div style="font-size:0.8rem;color:var(--text-muted);">مبيعات: ${this.fmt(inv.salesTotal)} | مرتجع: ${this.fmt(inv.returnsTotal)} | مجمل ربح: ${this.fmt(inv.grossProfit)}</div>
                </div>

                <div class="stat-card" style="background:var(--bg-card);border:1px solid var(--border-color);border-radius:12px;padding:16px;border-right:4px solid #8b5cf6;">
                    <div style="font-size:0.85rem;color:var(--text-muted);">📦 التكلفة اللي اتباعت (COGS)</div>
                    <div style="font-size:1.45rem;font-weight:700;margin:6px 0;color:#8b5cf6;">${this.fmt(inv.cogs)} <span style="font-size:0.8rem">ج.م</span></div>
                    <div style="font-size:0.8rem;color:var(--text-muted);">هامش ربح المبيعات: <b>${inv.netSales > 0 ? ((inv.grossProfit / inv.netSales) * 100).toFixed(1) : '0.0'}%</b> | مجمل ربح: ${this.fmt(inv.grossProfit)}</div>
                </div>

                <div class="stat-card" style="background:var(--bg-card);border:1px solid var(--border-color);border-radius:12px;padding:16px;border-right:4px solid #0d9488;">
                    <div style="font-size:0.85rem;color:var(--text-muted);">🏷️ خصم المشتريات المكتسب (مضاف للربح)</div>
                    <div style="font-size:1.45rem;font-weight:700;margin:6px 0;color:#0d9488;">+ ${this.fmt(inv.purchaseDiscountTotal || 0)} <span style="font-size:0.8rem">ج.م</span></div>
                    <div style="font-size:0.8rem;color:var(--text-muted);">إجمالي الربح بالخصم: <b>${this.fmt((inv.grossProfit || 0) + (inv.purchaseDiscountTotal || 0))}</b></div>
                </div>

                <div class="stat-card" style="background:var(--bg-card);border:1px solid var(--border-color);border-radius:12px;padding:16px;border-right:4px solid ${profitColor};">
                    <div style="font-size:0.85rem;color:var(--text-muted);">🏆 صافي الربح والعائد (ROI)</div>
                    <div style="font-size:1.45rem;font-weight:700;margin:6px 0;color:${profitColor};">${this.fmt(inv.netProfit)} <span style="font-size:0.8rem">ج.م</span></div>
                    <div style="font-size:0.8rem;color:var(--text-muted);">ربح مبيعات (${this.fmt(inv.grossProfit)}) + خصم مشتريات (${this.fmt(inv.purchaseDiscountTotal || 0)}) − مصروفات (${this.fmt(inv.expensesTotal)}) | ROI: <b>${(inv.roiPercent || 0).toFixed(1)}%</b></div>
                </div>

                <div class="stat-card" style="background:var(--bg-card);border:1px solid var(--border-color);border-radius:12px;padding:16px;border-right:4px solid ${netValColor};">
                    <div style="font-size:0.85rem;color:var(--text-muted);">🏦 صافي قيمة النشاط (Equity)</div>
                    <div style="font-size:1.45rem;font-weight:700;margin:6px 0;color:${netValColor};">${this.fmt(inv.netBusinessValue)} <span style="font-size:0.8rem">ج.م</span></div>
                    <div style="font-size:0.8rem;color:var(--text-muted);">سيولة: ${this.fmt(inv.cashLiquidity)} | ديون موردين: <span style="color:#ef4444">${this.fmt(inv.supplierDebt)}</span></div>
                </div>
            </div>

            <!-- شريط المعادلة والتنبيهات السريعة -->
            <div style="background:var(--bg-card);border:1px solid var(--border-color);border-radius:10px;padding:12px 16px;margin-bottom:18px;font-size:0.88rem;display:flex;flex-wrap:wrap;gap:14px;justify-content:space-between;align-items:center;">
                <div>📐 <b>معادلة الاستثمار:</b> تكلفة المخزن (<b>${this.fmt(inv.totalStockCost)}</b>) + صافي السيولة (<b>${this.fmt(inv.cashLiquidity)}</b>) − ديون الموردين (<b>${this.fmt(inv.supplierDebt)}</b>) = <b style="color:${netValColor}">${this.fmt(inv.netBusinessValue)} ج.م</b></div>
                <div>🚨 مطلوب إعادة طلب: <b style="color:#ef4444">${reorderCount}</b> | 💤 رأس مال مجمد بالراكد: <b style="color:#f59e0b">${this.fmt(stagnantCap)} ج.م</b> (${inv.stagnantCount || 0} صنف)</div>
                ${(inv.laborRevenue > 0 || inv.importRevenue > 0) ? `
                <div style="width:100%;padding-top:8px;border-top:1px dashed var(--border-color);display:flex;gap:18px;flex-wrap:wrap;">
                    ${inv.laborRevenue > 0 ? `<span>🔧 <b>إيراد المصنعيات والتركيب (ربح 100%):</b> <b style="color:#10b981">${this.fmt(inv.laborRevenue)} ج.م</b></span>` : ''}
                    ${inv.importRevenue > 0 ? `<span>📦 <b>مبيعات استيراد 1/2/3 (هامش ربح 30%):</b> <b>${this.fmt(inv.importRevenue)} ج.م</b> (ربح مقدر: <b style="color:#0ea5e9">${this.fmt(inv.importRevenue * 0.30)} ج.م</b>)</span>` : ''}
                </div>` : ''}
            </div>

            <!-- التبويبات الاحترافية -->
            <div style="background:var(--bg-card);border:1px solid var(--border-color);border-radius:12px;padding:16px;">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                        ${this.tabBtn('monthly', '📅 الأداء الشهري')}
                        ${this.tabBtn('abc', '📊 تحليل ABC (80/20)')}
                        ${this.tabBtn('reorder', `🚨 إعادة الطلب (${reorderCount})`)}
                        ${this.tabBtn('top_selling', '🔥 الأكثر مبيعاً')}
                        ${this.tabBtn('top_profit', '💎 الأعلى ربحاً')}
                        ${this.tabBtn('stagnant', '💤 الأصناف الراكدة')}
                        ${this.tabBtn('low', '⚠️ النواقص والسالب')}
                        ${this.tabBtn('all', `📦 كل الأصناف (${items.length})`)}
                    </div>
                    ${this.activeTab !== 'monthly' ? `<input type="text" id="invSearchInput" class="form-control" style="max-width:260px;" placeholder="🔍 بحث بالكود أو اسم الصنف..." value="${this.esc(this.searchQuery)}" oninput="Inventory.onSearch(this.value)">` : ''}
                </div>

                <div id="invTableWrap">${this.buildTabContent(items, branch)}</div>
            </div>

            <!-- Modal إضافة/تعديل صنف -->
            <div id="invItemModal" class="modal" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:2000;align-items:center;justify-content:center;padding:16px;">
                <div style="background:var(--bg-card);border-radius:12px;max-width:480px;width:100%;padding:20px;border:1px solid var(--border-color);">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
                        <h3 id="invModalTitle" style="margin:0;">إضافة صنف للمخزن</h3>
                        <button class="btn btn-sm" onclick="Inventory.closeItemModal()">✖</button>
                    </div>
                    <form id="invItemForm" onsubmit="Inventory.saveItem(event)">
                        <input type="hidden" id="invEditId">
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
                            <div>
                                <label>كود الصنف</label>
                                <input type="text" id="invCode" class="form-control" required>
                            </div>
                            <div>
                                <label>الفرع</label>
                                <select id="invBranch" class="form-control">
                                    <option value="cheri">بيت الشيري</option>
                                    <option value="almahaba">شركة المحبة</option>
                                </select>
                            </div>
                        </div>
                        <div style="margin-bottom:10px;">
                            <label>اسم الصنف</label>
                            <input type="text" id="invName" class="form-control" required>
                        </div>
                        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:16px;">
                            <div>
                                <label>الكمية</label>
                                <input type="number" step="0.01" id="invQty" class="form-control" required>
                            </div>
                            <div>
                                <label>سعر التكلفة</label>
                                <input type="number" step="0.01" id="invCost" class="form-control" required>
                            </div>
                            <div>
                                <label>سعر البيع</label>
                                <input type="number" step="0.01" id="invSell" class="form-control" required>
                            </div>
                        </div>
                        <div style="display:flex;justify-content:flex-end;gap:8px;">
                            <button type="button" class="btn" onclick="Inventory.closeItemModal()">إلغاء</button>
                            <button type="submit" class="btn btn-primary">💾 حفظ الصنف</button>
                        </div>
                    </form>
                </div>
            </div>
        `;
        if (window.PdfImporter) window.PdfImporter.updateBadges();
    },

    tabBtn(id, label) {
        const active = this.activeTab === id;
        return `<button class="btn btn-sm ${active ? 'btn-primary' : ''}" style="${active ? '' : 'background:var(--bg-main);border:1px solid var(--border-color);'}" onclick="Inventory.setTab('${id}')">${label}</button>`;
    },

    setTab(tab) {
        this.activeTab = tab;
        this.displayLimit = 100;
        this.render();
    },

    onSearch(val) {
        this.searchQuery = val || '';
        this.displayLimit = 100;
        const branch = window.DB.getActiveStore ? window.DB.getActiveStore() : 'all';
        const items = window.DB.getInventory ? window.DB.getInventory(branch) : [];
        const wrap = document.getElementById('invTableWrap');
        if (wrap) wrap.innerHTML = this.buildTabContent(items, branch);
    },

    showMore() {
        this.displayLimit += 150;
        const branch = window.DB.getActiveStore ? window.DB.getActiveStore() : 'all';
        const items = window.DB.getInventory ? window.DB.getInventory(branch) : [];
        const wrap = document.getElementById('invTableWrap');
        if (wrap) wrap.innerHTML = this.buildTabContent(items, branch);
    },

    buildTabContent(allItems, branch) {
        if (this.activeTab === 'monthly') return this.buildMonthlyHtml(branch);
        if (this.activeTab === 'abc') return this.buildABCHtml(allItems);
        return this.buildTableHtml(allItems);
    },

    buildMonthlyHtml(branch) {
        const rows = this.getMonthlyStats(branch);
        if (rows.length === 0) {
            return `<div style="text-align:center;padding:30px;color:var(--text-muted);">لا توجد حركات مسجلة لهذا الفرع بعد</div>`;
        }
        const marginRatio = (window.DB && window.DB.getGrossMarginRatio) ? window.DB.getGrossMarginRatio(branch) : 0.25;
        const maxSales = Math.max(...rows.map(r => r.sales), 1);
        let totS = 0, totR = 0, totCogs = 0, totP = 0, totDisc = 0, totPay = 0, totE = 0, totCnt = 0, totGP = 0, totNP = 0;

        const bodyHtml = rows.map(r => {
            const net = r.sales - r.returns;
            const cogsVal = (r.cogs !== undefined) ? r.cogs : Math.max(0, net) * (1 - marginRatio);
            const gp = net - cogsVal;
            const disc = r.purchaseDiscount || 0;
            const np = gp + disc - r.expenses;
            totS += r.sales; totR += r.returns; totCogs += cogsVal; totP += r.purchases; totDisc += disc; totPay += r.payments; totE += r.expenses; totCnt += r.salesCount;
            totGP += gp; totNP += np;
            const pct = Math.round((r.sales / maxSales) * 100);
            return `
                <tr>
                    <td><b>${r.month}</b></td>
                    <td>${r.salesCount}</td>
                    <td>
                        <div style="font-weight:700;color:#0ea5e9;">${this.fmt(r.sales)}</div>
                        <div style="height:5px;background:rgba(14,165,233,0.18);border-radius:4px;margin-top:4px;overflow:hidden;">
                            <div style="height:100%;width:${pct}%;background:#0ea5e9;"></div>
                        </div>
                    </td>
                    <td style="color:#ef4444;">${this.fmt(r.returns)}</td>
                    <td style="color:#10b981;font-weight:700;">${this.fmt(net)}</td>
                    <td style="color:#8b5cf6;font-weight:600;">${this.fmt(cogsVal)}</td>
                    <td>${this.fmt(r.purchases)}</td>
                    <td style="color:#0d9488;font-weight:600;">+ ${this.fmt(disc)}</td>
                    <td>${this.fmt(r.payments)}</td>
                    <td style="color:#f59e0b;">${this.fmt(r.expenses)}</td>
                    <td style="color:#0284c7;font-weight:700;">${this.fmt(gp)}</td>
                    <td style="color:${np >= 0 ? '#10b981' : '#ef4444'};font-weight:700;">${this.fmt(np)}</td>
                </tr>
            `;
        }).join('');

        return `
            <div style="margin-bottom:10px;font-size:0.86rem;color:var(--text-muted);">📌 ملخص المبيعات والأرباح الشهرية (متوسط هامش ربح المبيعات: <b>${(marginRatio * 100).toFixed(1)}%</b> — يشمل خصم المشتريات المكتسب المضاف للربح):</div>
            <div style="overflow-x:auto;">
                <table class="data-table" style="width:100%;border-collapse:collapse;">
                    <thead>
                        <tr>
                            <th>الشهر</th>
                            <th>عدد الفواتير</th>
                            <th>إجمالي المبيعات</th>
                            <th>المرتجعات</th>
                            <th>صافي المبيعات</th>
                            <th>التكلفة اللي اتباعت</th>
                            <th>المشتريات</th>
                            <th>خصم مشتريات (+)</th>
                            <th>سداد الموردين</th>
                            <th>المصروفات المسجلة</th>
                            <th>مجمل ربح المبيعات</th>
                            <th>صافي الربح (بالخصم)</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${bodyHtml}
                        <tr style="background:rgba(99,102,241,0.1);font-weight:700;">
                            <td>الإجمالي الكلي</td>
                            <td>${totCnt}</td>
                            <td style="color:#0ea5e9;">${this.fmt(totS)}</td>
                            <td style="color:#ef4444;">${this.fmt(totR)}</td>
                            <td style="color:#10b981;">${this.fmt(totS - totR)}</td>
                            <td style="color:#8b5cf6;">${this.fmt(totCogs)}</td>
                            <td>${this.fmt(totP)}</td>
                            <td style="color:#0d9488;">+ ${this.fmt(totDisc)}</td>
                            <td>${this.fmt(totPay)}</td>
                            <td style="color:#f59e0b;">${this.fmt(totE)}</td>
                            <td style="color:#0284c7;">${this.fmt(totGP)}</td>
                            <td style="color:${totNP >= 0 ? '#10b981' : '#ef4444'};">${this.fmt(totNP)}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        `;
    },

    buildABCHtml(allItems) {
        const q = this.searchQuery.trim().toLowerCase();
        let abcList = this.getABCData(allItems);
        const classA = abcList.filter(x => x.abc === 'A');
        const classB = abcList.filter(x => x.abc === 'B');
        const classC = abcList.filter(x => x.abc === 'C');

        if (q) {
            abcList = abcList.filter(i => String(i.code || '').toLowerCase().includes(q) || String(i.name || '').toLowerCase().includes(q));
        }
        const sliced = abcList.slice(0, this.displayLimit);

        return `
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-bottom:14px;">
                <div style="background:rgba(16,185,129,0.1);border:1px solid #10b981;border-radius:8px;padding:10px;">
                    <div style="font-weight:700;color:#10b981;">🥇 الفئة A (أهم 80% من المبيعات)</div>
                    <div style="font-size:0.85rem;margin-top:4px;"><b>${classA.length}</b> صنف — يجب ألا تنفد أبداً من المخزن</div>
                </div>
                <div style="background:rgba(59,130,246,0.1);border:1px solid #3b82f6;border-radius:8px;padding:10px;">
                    <div style="font-weight:700;color:#3b82f6;">🥈 الفئة B (الـ 15% التالية)</div>
                    <div style="font-size:0.85rem;margin-top:4px;"><b>${classB.length}</b> صنف — حركة بيع متوسطة ومستقرة</div>
                </div>
                <div style="background:rgba(245,158,11,0.1);border:1px solid #f59e0b;border-radius:8px;padding:10px;">
                    <div style="font-weight:700;color:#f59e0b;">🥉 الفئة C (أقل 5% من المبيعات)</div>
                    <div style="font-size:0.85rem;margin-top:4px;"><b>${classC.length}</b> صنف — حركة بطيئة (تجنب التخزين الزائد)</div>
                </div>
            </div>
            <div style="overflow-x:auto;">
                <table class="data-table" style="width:100%;border-collapse:collapse;">
                    <thead>
                        <tr>
                            <th>الفئة</th>
                            <th>الكود</th>
                            <th>اسم الصنف</th>
                            <th>المباع</th>
                            <th>إيراد البيع</th>
                            <th>نسبة من المبيعات</th>
                            <th>هامش الربح %</th>
                            <th>الربح المحقق</th>
                            <th>المتبقي بالمخزن</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${sliced.map(it => {
                            const badgeColor = it.abc === 'A' ? '#10b981' : (it.abc === 'B' ? '#3b82f6' : '#f59e0b');
                            return `<tr>
                                <td><span style="background:${badgeColor};color:#fff;padding:2px 8px;border-radius:6px;font-weight:700;">${it.abc}</span></td>
                                <td><code>${this.esc(it.code)}</code></td>
                                <td>${this.esc(it.name)}</td>
                                <td>${this.fmtInt(it.soldQty)}</td>
                                <td><b>${this.fmt(it.rev)}</b></td>
                                <td>${it.revShare.toFixed(2)}%</td>
                                <td style="color:${it.marginPct >= 20 ? '#10b981' : '#f59e0b'};font-weight:600;">${it.marginPct.toFixed(1)}%</td>
                                <td style="color:${it.profit >= 0 ? '#10b981' : '#ef4444'};font-weight:700;">${this.fmt(it.profit)}</td>
                                <td>${this.fmtInt(it.qty)}</td>
                            </tr>`;
                        }).join('')}
                    </tbody>
                </table>
            </div>
            ${abcList.length > sliced.length ? `<div style="text-align:center;margin-top:12px;"><button class="btn btn-sm" onclick="Inventory.showMore()">عرض المزيد (${sliced.length} من ${abcList.length})</button></div>` : ''}
        `;
    },

    buildTableHtml(allItems) {
        let list = allItems.slice();
        const q = this.searchQuery.trim().toLowerCase();
        if (q) {
            list = list.filter(i =>
                String(i.code || '').toLowerCase().includes(q) ||
                String(i.name || '').toLowerCase().includes(q)
            );
        }

        if (this.activeTab === 'top_selling') {
            list = list.filter(i => (i.soldQty || 0) > 0).sort((a, b) => (b.soldQty || 0) - (a.soldQty || 0));
        } else if (this.activeTab === 'top_profit') {
            list = list.filter(i => (i.soldQty || 0) > 0).map(i => ({
                ...i,
                estProfit: this.calcItemProfit(i).profit
            })).sort((a, b) => b.estProfit - a.estProfit);
        } else if (this.activeTab === 'stagnant') {
            list = list.filter(i => !i.isLabor && !i.isImportPlaceholder && (i.qty || 0) > 0 && (i.soldQty || 0) === 0)
                .sort((a, b) => ((b.qty || 0) * (b.costPrice || 0)) - ((a.qty || 0) * (a.costPrice || 0)));
        } else if (this.activeTab === 'reorder') {
            list = list.filter(i => !i.isLabor && !i.isImportPlaceholder && (i.soldQty || 0) >= 3 && (i.qty || 0) <= 2)
                .sort((a, b) => (b.soldQty || 0) - (a.soldQty || 0));
        } else if (this.activeTab === 'low') {
            list = list.filter(i => !i.isLabor && !i.isImportPlaceholder && (i.qty || 0) <= 2).sort((a, b) => (a.qty || 0) - (b.qty || 0));
        }

        const totalCount = list.length;
        const sliced = list.slice(0, this.displayLimit);

        if (sliced.length === 0) {
            return `<div style="text-align:center;padding:30px;color:var(--text-muted);">لا توجد أصناف مطابقة للعرض</div>`;
        }

        const rows = sliced.map(item => {
            const qty = parseFloat(item.qty) || 0;
            const cost = parseFloat(item.costPrice) || 0;
            const sell = parseFloat(item.sellPrice) || 0;
            const totalCost = qty * cost;
            const soldQty = parseFloat(item.soldQty) || 0;
            const soldRev = parseFloat(item.soldRevenue) || 0;
            const estProfit = this.calcItemProfit(item).profit;
            const qtyBadge = qty < 0
                ? `<span style="color:#ef4444;font-weight:700;">${this.fmtInt(qty)}</span>`
                : qty <= 2
                    ? `<span style="color:#f59e0b;font-weight:700;">${this.fmtInt(qty)}</span>`
                    : `<span style="color:#10b981;font-weight:600;">${this.fmtInt(qty)}</span>`;

            return `
                <tr>
                    <td><code>${this.esc(item.code)}</code></td>
                    <td style="font-weight:500;">${this.esc(item.name)}</td>
                    <td>${qtyBadge}</td>
                    <td>${this.fmt(cost)}</td>
                    <td>${this.fmt(sell)}</td>
                    <td><b>${this.fmt(totalCost)}</b></td>
                    <td>${this.fmtInt(soldQty)}</td>
                    <td>${this.fmt(soldRev)}</td>
                    <td style="color:${estProfit >= 0 ? '#10b981' : '#ef4444'};font-weight:600;">${this.fmt(estProfit)}</td>
                    <td>
                        <button class="btn btn-sm" onclick="Inventory.openItemModal('${this.esc(item.id)}')" title="تعديل">✏️</button>
                        <button class="btn btn-sm" onclick="Inventory.deleteItem('${this.esc(item.id)}')" title="حذف">🗑️</button>
                    </td>
                </tr>
            `;
        }).join('');

        const moreBtn = totalCount > sliced.length
            ? `<div style="text-align:center;margin-top:12px;"><button class="btn btn-sm" onclick="Inventory.showMore()">عرض المزيد (${sliced.length} من ${totalCount})</button></div>`
            : `<div style="text-align:center;margin-top:8px;color:var(--text-muted);font-size:0.82rem;">عرض ${sliced.length} من ${totalCount} صنف</div>`;

        return `
            <div style="overflow-x:auto;">
                <table class="data-table" style="width:100%;border-collapse:collapse;">
                    <thead>
                        <tr>
                            <th>الكود</th>
                            <th>اسم الصنف</th>
                            <th>الكمية</th>
                            <th>التكلفة</th>
                            <th>سعر البيع</th>
                            <th>إجمالي التكلفة</th>
                            <th>المباع</th>
                            <th>إيراد البيع</th>
                            <th>الربح المقدر</th>
                            <th>إجراءات</th>
                        </tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
            ${moreBtn}
        `;
    },

    printAnalyticsReport() {
        const branch = window.DB.getActiveStore ? window.DB.getActiveStore() : 'all';
        const branchName = window.DB.getStoreName ? window.DB.getStoreName(branch) : 'الكل';
        const inv = window.DB.getInvestmentSummary ? window.DB.getInvestmentSummary(branch) : {};
        const items = window.DB.getInventory ? window.DB.getInventory(branch) : [];
        const monthly = this.getMonthlyStats(branch);
        const abcAll = this.getABCData(items);
        const classA = abcAll.filter(x => x.abc === 'A');
        const classB = abcAll.filter(x => x.abc === 'B');
        const classC = abcAll.filter(x => x.abc === 'C');

        const topSelling = items.filter(i => (i.soldQty || 0) > 0).sort((a, b) => (b.soldQty || 0) - (a.soldQty || 0)).slice(0, 30);
        const topProfit = abcAll.slice().sort((a, b) => b.profit - a.profit).slice(0, 30);
        const reorderList = items.filter(i => (i.soldQty || 0) >= 3 && (i.qty || 0) <= 2).sort((a, b) => (b.soldQty || 0) - (a.soldQty || 0));
        const stagnantAll = items.filter(i => (i.qty || 0) > 0 && (i.soldQty || 0) === 0)
            .sort((a, b) => ((b.qty || 0) * (b.costPrice || 0)) - ((a.qty || 0) * (a.costPrice || 0)));
        const stagnantCap = stagnantAll.reduce((s, i) => s + ((parseFloat(i.qty) || 0) * (parseFloat(i.costPrice) || 0)), 0);
        const lowAndNeg = items.filter(i => (i.qty || 0) <= 2).sort((a, b) => (a.qty || 0) - (b.qty || 0));

        let totS = 0, totR = 0, totCogs = 0, totP = 0, totDisc = 0, totPay = 0, totE = 0;
        monthly.forEach(m => { totS += m.sales; totR += m.returns; totCogs += (m.cogs || 0); totP += m.purchases; totDisc += (m.purchaseDiscount || 0); totPay += m.payments; totE += m.expenses; });

        const win = window.open('', '_blank', 'width=1050,height=800');
        if (!win) return;
        win.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
            <title>التقرير التحليلي الشامل للمخزن والاستثمار - ${this.esc(branchName)}</title>
            <style>
                * { box-sizing: border-box; }
                body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; direction: rtl; padding: 24px; color: #0f172a; font-size: 11.5px; line-height: 1.45; background: #fff; }
                .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #0d9488; padding-bottom: 12px; margin-bottom: 16px; }
                .header h1 { margin: 0; font-size: 18px; color: #0f172a; }
                .header .meta { text-align: left; font-size: 11px; color: #475569; }
                .cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 12px; }
                .card { border: 1px solid #cbd5e1; border-top: 3px solid #0d9488; border-radius: 8px; padding: 10px; background: #f8fafc; }
                .card small { color: #64748b; display: block; margin-bottom: 4px; }
                .card b { font-size: 14px; color: #0f172a; }
                .eq-bar { background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; margin-bottom: 18px; font-size: 11.5px; }
                .sec-title { background: #0f172a; color: #fff; padding: 6px 12px; border-radius: 6px; font-size: 13px; margin: 18px 0 8px; page-break-after: avoid; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 11px; }
                th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: right; }
                th { background: #e2e8f0; color: #0f172a; font-weight: 700; }
                tr:nth-child(even) td { background: #f8fafc; }
                tr { page-break-inside: avoid; }
                .tot-row td { background: #e0f2fe !important; font-weight: 700; }
                .badge { display: inline-block; padding: 1px 6px; border-radius: 4px; color: #fff; font-weight: 700; font-size: 10px; }
                .no-print { margin-bottom: 12px; text-align: left; }
                @media print {
                    body { padding: 8px; }
                    .no-print { display: none; }
                    .sec-title { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                    th, .tot-row td, .badge { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                }
            </style></head><body>
            <div class="no-print">
                <button onclick="window.print()" style="padding:8px 18px;background:#0d9488;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:bold;">🖨️ طباعة / حفظ PDF</button>
            </div>
            <div class="header">
                <div>
                    <h1>📦 التقرير التحليلي الشامل للمخزن والاستثمار — ${this.esc(branchName)}</h1>
                    <div style="color:#475569;margin-top:3px;">يشمل: معادلة الاستثمار، الأداء الشهري، تحليل ABC، الأكثر مبيعاً وربحاً، إعادة الطلب، الراكد، والنواقص</div>
                </div>
                <div class="meta">
                    <div>تاريخ التقرير: <b>${new Date().toLocaleDateString('ar-EG')}</b></div>
                    <div>إجمالي الأصناف: <b>${this.fmtInt(inv.itemCount)}</b> | الوحدات: <b>${this.fmtInt(inv.totalUnits)}</b></div>
                </div>
            </div>

            <div class="cards">
                <div class="card"><small>💰 تكلفة المخزن (رأس المال)</small><b>${this.fmt(inv.totalStockCost)} ج.م</b><small style="margin-top:3px;">بيع متوقع: ${this.fmt(inv.totalSellValue)}</small></div>
                <div class="card" style="border-top-color:#0ea5e9;"><small>📈 صافي المبيعات</small><b>${this.fmt(inv.netSales)} ج.م</b><small style="margin-top:3px;">مجمل ربح المبيعات: ${this.fmt(inv.grossProfit)}</small></div>
                <div class="card" style="border-top-color:#8b5cf6;"><small>📦 التكلفة اللي اتباعت (COGS)</small><b>${this.fmt(inv.cogs)} ج.م</b><small style="margin-top:3px;">نسبة الهامش: ${inv.netSales > 0 ? ((inv.grossProfit / inv.netSales) * 100).toFixed(1) : '0.0'}%</small></div>
                <div class="card" style="border-top-color:#0d9488;"><small>🏷️ خصم المشتريات المكتسب (+)</small><b>+ ${this.fmt(inv.purchaseDiscountTotal || 0)} ج.م</b><small style="margin-top:3px;">إجمالي الربح بالخصم: ${this.fmt((inv.grossProfit || 0) + (inv.purchaseDiscountTotal || 0))}</small></div>
                <div class="card" style="border-top-color:#10b981;"><small>🏆 صافي الربح (ROI ${(inv.roiPercent || 0).toFixed(1)}%)</small><b>${this.fmt(inv.netProfit)} ج.م</b><small style="margin-top:3px;">مصروفات: ${this.fmt(inv.expensesTotal)}</small></div>
                <div class="card" style="border-top-color:#6366f1;"><small>🏦 صافي قيمة النشاط (Equity)</small><b>${this.fmt(inv.netBusinessValue)} ج.م</b><small style="margin-top:3px;">سيولة: ${this.fmt(inv.cashLiquidity)} | ديون: ${this.fmt(inv.supplierDebt)}</small></div>
            </div>
            <div class="eq-bar">
                📐 <b>معادلة الاستثمار:</b> تكلفة المخزن (<b>${this.fmt(inv.totalStockCost)}</b>) + صافي السيولة (<b>${this.fmt(inv.cashLiquidity)}</b>) − ديون الموردين (<b>${this.fmt(inv.supplierDebt)}</b>) = <b>${this.fmt(inv.netBusinessValue)} ج.م</b>
                &nbsp;|&nbsp; 💤 رأس مال مجمد بالراكد: <b>${this.fmt(stagnantCap)} ج.م</b> (${stagnantAll.length} صنف)
                &nbsp;|&nbsp; ⚠️ نواقص/سالب: <b>${lowAndNeg.length}</b> صنف
            </div>

            <div class="sec-title">1️⃣ ملخص الأداء والأرباح الشهرية (شهر بشهر — متوسط هامش الربح ${(((window.DB && window.DB.getGrossMarginRatio) ? window.DB.getGrossMarginRatio(branch) : 0.25) * 100).toFixed(1)}%)</div>
            <table><thead><tr><th>الشهر</th><th>عدد الفواتير</th><th>المبيعات</th><th>المرتجعات</th><th>صافي المبيعات</th><th>التكلفة المباعة</th><th>المشتريات</th><th>خصم مشتريات (+)</th><th>سداد الموردين</th><th>المصروفات</th><th>مجمل ربح المبيعات</th><th>صافي الربح (بالخصم)</th></tr></thead>
            <tbody>
                ${(() => {
                    const mr = (window.DB && window.DB.getGrossMarginRatio) ? window.DB.getGrossMarginRatio(branch) : 0.25;
                    let tGP = 0, tNP = 0;
                    const rHtml = monthly.map(m => {
                        const netS = m.sales - m.returns;
                        const cogsVal = (m.cogs !== undefined) ? m.cogs : Math.max(0, netS) * (1 - mr);
                        const gp = netS - cogsVal;
                        const disc = m.purchaseDiscount || 0;
                        const np = gp + disc - m.expenses;
                        tGP += gp; tNP += np;
                        return `<tr><td><b>${m.month}</b></td><td>${m.salesCount}</td><td>${this.fmt(m.sales)}</td><td style="color:#dc2626;">${this.fmt(m.returns)}</td><td style="color:#059669;font-weight:bold;">${this.fmt(netS)}</td><td style="color:#7c3aed;">${this.fmt(cogsVal)}</td><td>${this.fmt(m.purchases)}</td><td style="color:#0d9488;">+ ${this.fmt(disc)}</td><td>${this.fmt(m.payments)}</td><td>${this.fmt(m.expenses)}</td><td style="color:#0284c7;font-weight:bold;">${this.fmt(gp)}</td><td style="color:${np>=0?'#059669':'#dc2626'};font-weight:bold;">${this.fmt(np)}</td></tr>`;
                    }).join('');
                    return rHtml + `<tr class="tot-row"><td>الإجمالي الكلي</td><td>${monthly.reduce((s,m)=>s+m.salesCount,0)}</td><td>${this.fmt(totS)}</td><td>${this.fmt(totR)}</td><td>${this.fmt(totS - totR)}</td><td style="color:#7c3aed;">${this.fmt(totCogs)}</td><td>${this.fmt(totP)}</td><td style="color:#0d9488;">+ ${this.fmt(totDisc)}</td><td>${this.fmt(totPay)}</td><td>${this.fmt(totE)}</td><td style="color:#0284c7;">${this.fmt(tGP)}</td><td style="color:${tNP>=0?'#059669':'#dc2626'};">${this.fmt(tNP)}</td></tr>`;
                })()}
            </tbody></table>

            <div class="sec-title">2️⃣ تحليل ABC (قاعدة باريتو 80/20) — ملخص الفئات وأهم 30 صنفاً</div>
            <div style="margin-bottom:8px;font-size:11px;">🥇 <b>فئة A (80% من الإيرادات):</b> ${classA.length} صنف | 🥈 <b>فئة B (15%):</b> ${classB.length} صنف | 🥉 <b>فئة C (5%):</b> ${classC.length} صنف</div>
            <table><thead><tr><th>الفئة</th><th>الكود</th><th>اسم الصنف</th><th>المباع</th><th>إيراد البيع</th><th>نسبة الإيراد</th><th>هامش الربح %</th><th>الربح المحقق</th><th>المتبقي</th></tr></thead>
            <tbody>${abcAll.slice(0, 30).map(i => `<tr><td><span class="badge" style="background:${i.abc==='A'?'#10b981':(i.abc==='B'?'#3b82f6':'#f59e0b')};">${i.abc}</span></td><td>${this.esc(i.code)}</td><td>${this.esc(i.name)}</td><td>${this.fmtInt(i.soldQty)}</td><td><b>${this.fmt(i.rev)}</b></td><td>${i.revShare.toFixed(2)}%</td><td>${i.marginPct.toFixed(1)}%</td><td><b>${this.fmt(i.profit)}</b></td><td>${this.fmtInt(i.qty)}</td></tr>`).join('')}</tbody></table>

            <div class="sec-title">3️⃣ أكثر 30 صنفاً مبيعاً (بالكمية)</div>
            <table><thead><tr><th>#</th><th>الكود</th><th>اسم الصنف</th><th>الكمية المباعة</th><th>إيراد البيع</th><th>التكلفة</th><th>البيع</th><th>المتبقي بالمخزن</th></tr></thead>
            <tbody>${topSelling.map((i, idx) => `<tr><td>${idx+1}</td><td>${this.esc(i.code)}</td><td>${this.esc(i.name)}</td><td><b>${this.fmtInt(i.soldQty)}</b></td><td>${this.fmt(i.soldRevenue)}</td><td>${this.fmt(i.costPrice)}</td><td>${this.fmt(i.sellPrice)}</td><td>${this.fmtInt(i.qty)}</td></tr>`).join('')}</tbody></table>

            <div class="sec-title">4️⃣ أعلى 30 صنفاً تحقيقاً للربح</div>
            <table><thead><tr><th>#</th><th>الكود</th><th>اسم الصنف</th><th>المباع</th><th>الإيراد</th><th>الربح المحقق</th><th>هامش الربح %</th><th>المتبقي</th></tr></thead>
            <tbody>${topProfit.map((i, idx) => `<tr><td>${idx+1}</td><td>${this.esc(i.code)}</td><td>${this.esc(i.name)}</td><td>${this.fmtInt(i.soldQty)}</td><td>${this.fmt(i.rev)}</td><td style="color:#059669;font-weight:bold;">${this.fmt(i.profit)}</td><td>${i.marginPct.toFixed(1)}%</td><td>${this.fmtInt(i.qty)}</td></tr>`).join('')}</tbody></table>

            <div class="sec-title">5️⃣ قائمة إعادة الطلب العاجلة (مطلوب شراؤها فوراً — سحب عالي ورصيد منخفض/سالب: ${reorderList.length} صنف)</div>
            <table><thead><tr><th>الكود</th><th>اسم الصنف</th><th>الكمية المباعة</th><th>الرصيد الحالي</th><th>سعر التكلفة</th><th>سعر البيع</th></tr></thead>
            <tbody>${reorderList.length === 0 ? '<tr><td colspan="6" style="text-align:center;">لا توجد أصناف حرجة</td></tr>' : reorderList.map(i => `<tr><td>${this.esc(i.code)}</td><td>${this.esc(i.name)}</td><td><b>${this.fmtInt(i.soldQty)}</b></td><td style="color:#dc2626;font-weight:bold;">${this.fmtInt(i.qty)}</td><td>${this.fmt(i.costPrice)}</td><td>${this.fmt(i.sellPrice)}</td></tr>`).join('')}</tbody></table>

            <div class="sec-title">6️⃣ الأصناف الراكدة — أعلى 40 صنفاً من أصل ${stagnantAll.length} (إجمالي رأس المال المجمد: ${this.fmt(stagnantCap)} ج.م)</div>
            <table><thead><tr><th>#</th><th>الكود</th><th>اسم الصنف</th><th>الكمية</th><th>سعر التكلفة</th><th>رأس المال المجمد</th></tr></thead>
            <tbody>${stagnantAll.slice(0, 40).map((i, idx) => `<tr><td>${idx+1}</td><td>${this.esc(i.code)}</td><td>${this.esc(i.name)}</td><td>${this.fmtInt(i.qty)}</td><td>${this.fmt(i.costPrice)}</td><td><b>${this.fmt((i.qty || 0) * (i.costPrice || 0))}</b></td></tr>`).join('')}</tbody></table>

            <div class="sec-title">7️⃣ جميع النواقص والكميات السالبة (${lowAndNeg.length} صنف)</div>
            <table><thead><tr><th>الكود</th><th>اسم الصنف</th><th>الرصيد الحالي</th><th>المباع</th><th>سعر التكلفة</th><th>سعر البيع</th></tr></thead>
            <tbody>${lowAndNeg.length === 0 ? '<tr><td colspan="6" style="text-align:center;">لا توجد نواقص</td></tr>' : lowAndNeg.map(i => `<tr><td>${this.esc(i.code)}</td><td>${this.esc(i.name)}</td><td style="color:${(i.qty||0)<0?'#dc2626':'#d97706'};font-weight:bold;">${this.fmtInt(i.qty)}</td><td>${this.fmtInt(i.soldQty)}</td><td>${this.fmt(i.costPrice)}</td><td>${this.fmt(i.sellPrice)}</td></tr>`).join('')}</tbody></table>

            <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 300); };</script>
            </body></html>`);
        win.document.close();
    },

    openItemModal(id = null) {
        const modal = document.getElementById('invItemModal');
        if (!modal) return;
        const branch = window.DB.getActiveStore && window.DB.getActiveStore() !== 'all' ? window.DB.getActiveStore() : 'cheri';
        if (id) {
            const item = (window.DB.getInventory() || []).find(i => i.id == id);
            if (!item) return;
            document.getElementById('invModalTitle').textContent = 'تعديل صنف';
            document.getElementById('invEditId').value = item.id;
            document.getElementById('invCode').value = item.code || '';
            document.getElementById('invBranch').value = item.branch || 'cheri';
            document.getElementById('invName').value = item.name || '';
            document.getElementById('invQty').value = item.qty ?? 0;
            document.getElementById('invCost').value = item.costPrice ?? 0;
            document.getElementById('invSell').value = item.sellPrice ?? 0;
        } else {
            document.getElementById('invModalTitle').textContent = 'إضافة صنف جديد';
            document.getElementById('invEditId').value = '';
            document.getElementById('invCode').value = '';
            document.getElementById('invBranch').value = branch;
            document.getElementById('invName').value = '';
            document.getElementById('invQty').value = 1;
            document.getElementById('invCost').value = 0;
            document.getElementById('invSell').value = 0;
        }
        modal.style.display = 'flex';
    },

    closeItemModal() {
        const modal = document.getElementById('invItemModal');
        if (modal) modal.style.display = 'none';
    },

    saveItem(e) {
        e.preventDefault();
        const editId = document.getElementById('invEditId').value;
        const code = document.getElementById('invCode').value.trim();
        const branch = document.getElementById('invBranch').value;
        const name = document.getElementById('invName').value.trim();
        const qty = parseFloat(document.getElementById('invQty').value) || 0;
        const costPrice = parseFloat(document.getElementById('invCost').value) || 0;
        const sellPrice = parseFloat(document.getElementById('invSell').value) || 0;

        const existing = editId ? (window.DB.getInventory() || []).find(i => i.id == editId) : null;
        window.DB.saveInventoryItem({
            ...(existing || {}),
            id: editId || `inv_${branch}_${code}`,
            code,
            branch,
            name,
            qty,
            costPrice,
            sellPrice
        });
        this.closeItemModal();
        this.render();
        if (window.showToast) showToast('تم حفظ الصنف بنجاح', 'success');
    },

    deleteItem(id) {
        if (!confirm('هل تريد حذف هذا الصنف من المخزن؟')) return;
        window.DB.deleteInventoryItem(id);
        this.render();
        if (window.showToast) showToast('تم حذف الصنف', 'info');
    }
};
