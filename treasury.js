/**
 * ============================================================
 *  الخزنة واليومية - Treasury Module
 *  شركة المحبة لقطع الغيار
 * ============================================================
 */

window.Treasury = (function () {
    'use strict';

    let treasuryRenderLimit = 150;

    function init() {
        treasuryRenderLimit = 150;
        render();
    }

    function render() {
        const container = document.getElementById('page-treasury');
        if (!container) return;

        const suppliers = window.DB.getSuppliers();
        const suppliersOptions = suppliers.map(s => `<option value="${s.id}">${s.name}</option>`).join('');

        const employees = window.DB.getEmployees().filter(e => e.active !== false);
        const employeesOptions = employees.map(e => `<option value="${e.id}">${e.name}</option>`).join('');

        container.innerHTML = `
            <div class="treasury-page">
                <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                    <h2><i class="fas fa-wallet"></i> الخزنة والعمليات اليومية</h2>
                    <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                        <button class="btn btn-success print-hidden" id="btnCloseShift">
                            <i class="fas fa-cash-register"></i> تقفيل الخزنة اليومي
                        </button>
                        <button class="btn btn-info print-hidden" id="btnViewClosings">
                            <i class="fas fa-clipboard-check"></i> سجل تقفيل الخزنات
                        </button>
                        ${window.DB.hasPermission('*') ? `
                        <button class="btn btn-primary print-hidden" onclick="if(window.PdfImporter) PdfImporter.openModal('upload')">📄 رفع PDF مبيعات / مشتريات <span class="pdf-pending-badge" style="display:none;background:#ef4444;color:#fff;border-radius:999px;padding:1px 7px;font-size:0.75rem;margin-right:4px;">0</span></button>
                        <button class="btn btn-warning print-hidden" id="btnTreasuryReport">
                            <i class="fas fa-file-invoice-dollar"></i> استخراج تقرير مالي
                        </button>` : ''}
                    </div>
                </div>

                <!-- إحصائيات الخزنة الحالية -->
                <div class="stats-grid" id="treasuryStats" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:15px; margin-bottom:20px;">
                    <!-- سيتم تعبئتها ديناميكياً -->
                </div>

                <div class="split-layout">
                    <!-- نموذج إدخال حركة جديدة -->
                    <div class="form-section glass-card">
                        <h3><i class="fas fa-plus-circle"></i> إضافة حركة جديدة</h3>
                        <form id="treasuryForm">
                            <div class="form-group" style="margin-bottom: 12px;">
                                <label style="font-weight: bold; margin-bottom: 4px; display: block;">المحل / الفرع *</label>
                                <select id="trBranch" required class="input-field" style="width: 100%; font-weight: bold;">
                                    <option value="almahaba">🏪 محل المحبة</option>
                                    <option value="cheri">🍒 محل بيت الشيري</option>
                                </select>
                            </div>
                            <div class="form-group">
                                <label>نوع الحركة</label>
                                <select id="trType" required>
                                    <option value="sales">مبيعات</option>
                                    <option value="purchase">مشتريات</option>
                                    <option value="sales_return">مرتجعات مبيعات</option>
                                    <option value="expense">مصروفات عمومية</option>
                                    <option value="employee_advance">سلفة موظف (ترحيل للمرتبات)</option>
                                    <option value="supplier_payment">سداد دفعة لمورد</option>
                                    <option value="cash_in">إيراد آخر / إيداع نقدية</option>
                                </select>
                            </div>

                            <div class="form-group" id="supplierRow" style="display:none;">
                                <label>المورد</label>
                                <select id="trSupplier">
                                    <option value="" disabled selected>اختر المورد...</option>
                                    ${suppliersOptions}
                                </select>
                            </div>

                            <div class="form-group" id="employeeRow" style="display:none;">
                                <label>الموظف (تُخصم من الخزنة وترحل لمرتبه تلقائياً)</label>
                                <select id="trEmployee">
                                    <option value="" disabled selected>اختر الموظف...</option>
                                    ${employeesOptions}
                                </select>
                            </div>

                            <div class="form-group">
                                <label>التاريخ</label>
                                <input type="date" id="trDate" required value="${new Date().toISOString().split('T')[0]}">
                            </div>

                            <div id="salesAmountsRow" style="display:flex; flex-wrap:wrap; gap:10px;">
                                <div class="form-group" style="flex:1; min-width:100px;">
                                    <label>كاش</label>
                                    <input type="number" id="trCash" min="0" value="0">
                                </div>
                                <div class="form-group" style="flex:1; min-width:100px;">
                                    <label>فيزا</label>
                                    <input type="number" id="trVisa" min="0" value="0">
                                </div>
                                <div class="form-group" style="flex:1; min-width:100px;">
                                    <label>انستا باي</label>
                                    <input type="number" id="trInsta" min="0" value="0">
                                </div>
                                <div class="form-group" style="flex:1; min-width:100px;">
                                    <label>فودافون 73</label>
                                    <input type="number" id="trVF73" min="0" value="0">
                                </div>
                                <div class="form-group" style="flex:1; min-width:100px;">
                                    <label>فودافون 88</label>
                                    <input type="number" id="trVF88" min="0" value="0">
                                </div>
                            </div>

                            <div id="singleAmountRow" style="display:none; flex-wrap:wrap; gap:10px;">
                                <div class="form-group" style="flex:1; min-width:120px;">
                                    <label>المبلغ الإجمالي</label>
                                    <input type="number" id="trAmount" min="0" value="0">
                                </div>
                                <div class="form-group" style="flex:1; min-width:120px;">
                                    <label>طريقة الدفع</label>
                                    <select id="trPaymentMethod">
                                        <option value="cash">كاش</option>
                                        <option value="visa">فيزا / بنك</option>
                                        <option value="instapay">انستا باي</option>
                                        <option value="vf73">فودافون كاش 73</option>
                                        <option value="vf88">فودافون كاش 88</option>
                                        <option value="deferred" id="optDeferred" style="display:none;">آجل (تسجل على الحساب)</option>
                                    </select>
                                </div>
                            </div>

                            <div class="form-group">
                                <label>رقم الفاتورة / مرجع (اختياري)</label>
                                <input type="text" id="trInvoice">
                            </div>
                            <div class="form-group">
                                <label>البيان / ملاحظات</label>
                                <textarea id="trNotes" rows="2"></textarea>
                            </div>
                            <div class="form-group">
                                <label>إرفاق صورة / إيصال (اختياري)</label>
                                <input type="file" id="trImage" class="input-field" accept="image/*" style="width:100%; padding: 5px;">
                            </div>
                            <button type="submit" class="btn btn-success w-100">حفظ العملية</button>
                        </form>
                    </div>

                    <!-- سجل الحركات -->
                    <div class="table-section glass-card">
                        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 15px;">
                            <h3 style="margin: 0;"><i class="fas fa-history"></i> سجل العمليات المجمعة</h3>
                            <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
                                <label style="margin:0; font-size: 0.9em; font-weight:600;">من:</label>
                                <input type="date" id="filterTrFrom" class="input-field" style="padding: 5px; width: 130px;">
                                <label style="margin:0; font-size: 0.9em; font-weight:600;">إلى:</label>
                                <input type="date" id="filterTrTo" class="input-field" style="padding: 5px; width: 130px;">
                                <select id="filterTrBranch" class="input-field" style="padding: 5px; width: 130px; font-weight: bold;">
                                    <option value="all">🌐 كل الفروع</option>
                                    <option value="almahaba">🏪 المحبة</option>
                                    <option value="cheri">🍒 بيت الشيري</option>
                                </select>
                                <select id="filterTrType" class="input-field" style="padding: 5px; width: 130px;">
                                    <option value="all">كل العمليات</option>
                                    <option value="sales">مبيعات</option>
                                    <option value="purchase">مشتريات</option>
                                    <option value="payment">دفعات موردين</option>
                                    <option value="expense">مصروفات</option>
                                    <option value="employee_advance">سلف موظفين</option>
                                </select>
                                <button class="btn btn-secondary btn-sm" id="btnApplyTrFilter" title="تطبيق التصفية"><i class="fas fa-filter"></i> تصفية</button>
                                <button class="btn btn-outline btn-sm" id="btnResetTrFilter" title="إعادة تعيين الكل" style="padding: 5px 10px;"><i class="fas fa-undo"></i></button>
                            </div>
                        </div>
                        <div id="treasuryFilterSummary" style="display:none; margin-bottom:15px; padding:12px 18px; background:rgba(99,102,241,0.08); border-radius:10px; border:1px solid rgba(99,102,241,0.25); justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                        </div>
                        <div class="table-responsive">
                            <table class="table">
                                <thead>
                                    <tr>
                                        <th>التاريخ</th>
                                        <th>المحل / الفرع</th>
                                        <th>النوع</th>
                                        <th>الإجمالي</th>
                                        <th>طريقة الدفع</th>
                                        <th>البيان</th>
                                        <th>بواسطة</th>
                                        <th>إجراءات</th>
                                    </tr>
                                </thead>
                                <tbody id="treasuryTableBody">
                                    <!-- سيتم التعبئة ديناميكياً -->
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>

        `;

        const isLocked = window.DB.isBranchLocked ? window.DB.isBranchLocked() : false;
        const lockedBranch = window.DB.getUserAssignedBranch ? window.DB.getUserAssignedBranch() : 'all';
        const trBranchEl = document.getElementById('trBranch');
        const filterBranchEl = document.getElementById('filterTrBranch');
        if (isLocked && (lockedBranch === 'almahaba' || lockedBranch === 'cheri')) {
            if (trBranchEl) { trBranchEl.value = lockedBranch; trBranchEl.disabled = true; }
            if (filterBranchEl) { filterBranchEl.value = lockedBranch; filterBranchEl.disabled = true; }
        } else if (trBranchEl) {
            const cur = window.DB.getActiveStore ? window.DB.getActiveStore() : 'almahaba';
            trBranchEl.value = (cur === 'cheri') ? 'cheri' : 'almahaba';
        }

        attachEvents();
        updateStats();
        renderTable();
    }

    function attachEvents() {
        const form = document.getElementById('treasuryForm');
        const typeSelect = document.getElementById('trType');
        const supplierRow = document.getElementById('supplierRow');
        const salesAmountsRow = document.getElementById('salesAmountsRow');
        const singleAmountRow = document.getElementById('singleAmountRow');
        const optDeferred = document.getElementById('optDeferred');
        
        typeSelect.addEventListener('change', function() {
            const type = this.value;
            
            // Show/Hide Supplier Dropdown
            if (type === 'purchase' || type === 'supplier_payment') {
                supplierRow.style.display = 'block';
                document.getElementById('trSupplier').required = true;
            } else {
                supplierRow.style.display = 'none';
                document.getElementById('trSupplier').required = false;
            }

            // Show/Hide Employee Dropdown
            const employeeRow = document.getElementById('employeeRow');
            if (type === 'employee_advance') {
                if (employeeRow) employeeRow.style.display = 'block';
                const trEmp = document.getElementById('trEmployee');
                if (trEmp) trEmp.required = true;
            } else {
                if (employeeRow) employeeRow.style.display = 'none';
                const trEmp = document.getElementById('trEmployee');
                if (trEmp) trEmp.required = false;
            }

            // Show/Hide Amounts
            if (type === 'sales' || type === 'sales_return') {
                salesAmountsRow.style.display = 'flex';
                singleAmountRow.style.display = 'none';
            } else {
                salesAmountsRow.style.display = 'none';
                singleAmountRow.style.display = 'flex';
            }

            // Deferred Option (Only for Purchase)
            if (type === 'purchase') {
                optDeferred.style.display = 'block';
            } else {
                optDeferred.style.display = 'none';
                if (document.getElementById('trPaymentMethod').value === 'deferred') {
                    document.getElementById('trPaymentMethod').value = 'cash';
                }
            }
        });

        form.addEventListener('submit', function(e) {
            e.preventDefault();
            const branch = document.getElementById('trBranch')?.value || (window.DB.getActiveStore() === 'cheri' ? 'cheri' : 'almahaba');
            const type = typeSelect.value;
            const date = document.getElementById('trDate').value;
            const invoiceNo = document.getElementById('trInvoice').value;
            const notes = document.getElementById('trNotes').value;
            const paymentMethod = document.getElementById('trPaymentMethod').value;
            const supplierId = document.getElementById('trSupplier').value;
            let txId = null;

            if (type === 'sales' || type === 'sales_return') {
                const cash = parseFloat(document.getElementById('trCash').value) || 0;
                const visa = parseFloat(document.getElementById('trVisa').value) || 0;
                const instapay = parseFloat(document.getElementById('trInsta').value) || 0;
                const vf73 = parseFloat(document.getElementById('trVF73').value) || 0;
                const vf88 = parseFloat(document.getElementById('trVF88').value) || 0;
                
                const amount = cash + visa + instapay + vf73 + vf88;
                if (amount === 0) {
                    window.showToast('يجب إدخال مبلغ صحيح', 'error');
                    return;
                }

                txId = window.DB.addTreasuryTx({
                    branch, type, date, invoiceNo, notes,
                    cash, visa, instapay, vf73, vf88, amount
                });
            } 
            else if (type === 'purchase') {
                const amount = parseFloat(document.getElementById('trAmount').value) || 0;
                if (!supplierId || amount <= 0) {
                    window.showToast('الرجاء اختيار المورد وإدخال المبلغ', 'error');
                    return;
                }

                // إضافة المشتريات على حساب المورد (آجل مبدئياً)
                window.DB.addSupplierTx({
                    branch,
                    supplierId: parseInt(supplierId),
                    type: 'purchase',
                    date, amount, paymentMethod: 'deferred', invoiceNo, notes
                });

                // إذا لم تكن آجل، نضيف دفعة سداد فورية وتخصم من الخزنة
                if (paymentMethod !== 'deferred') {
                    txId = window.DB.addSupplierTx({
                        branch,
                        supplierId: parseInt(supplierId),
                        type: 'payment',
                        date, amount, paymentMethod, invoiceNo, notes: 'سداد فوري لفاتورة المشتريات'
                    });
                }
            }
            else if (type === 'supplier_payment') {
                const amount = parseFloat(document.getElementById('trAmount').value) || 0;
                if (!supplierId || amount <= 0) {
                    window.showToast('الرجاء اختيار المورد وإدخال المبلغ', 'error');
                    return;
                }

                txId = window.DB.addSupplierTx({
                    branch,
                    supplierId: parseInt(supplierId),
                    type: 'payment',
                    date, amount, paymentMethod, invoiceNo, notes
                });
            }
            else if (type === 'employee_advance') {
                const amount = parseFloat(document.getElementById('trAmount').value) || 0;
                const employeeId = document.getElementById('trEmployee')?.value;
                if (!employeeId || amount <= 0) {
                    window.showToast('الرجاء اختيار الموظف وإدخال المبلغ', 'error');
                    return;
                }

                const emp = window.DB.getEmployeeById(parseInt(employeeId));
                const empName = emp ? emp.name : 'موظف';
                const noteText = notes ? `سلفة موظف: ${empName} (${notes})` : `سلفة موظف: ${empName}`;

                txId = window.DB.addTreasuryTx({
                    branch,
                    type: 'employee_advance',
                    employeeId: parseInt(employeeId),
                    date, amount, paymentMethod, invoiceNo, notes: noteText
                });

                // ترحيل السلفة تلقائياً لشيت مرتبات هذا الشهر
                const txMonth = date.substring(0, 7);
                const salaryDetails = window.DB.getSalaryDetails(txMonth) || {};
                if (!salaryDetails[employeeId]) {
                    salaryDetails[employeeId] = { advances: 0, bonus: 0, overtimeDays: 0, leaveDeduction: 0, paidBonus: 0 };
                }
                salaryDetails[employeeId].advances = (salaryDetails[employeeId].advances || 0) + amount;
                window.DB.updateSalaryDetailsForEmployee(txMonth, parseInt(employeeId), salaryDetails[employeeId]);
            }
            else {
                // expense, cash_in
                const amount = parseFloat(document.getElementById('trAmount').value) || 0;
                if (amount <= 0) {
                    window.showToast('يجب إدخال مبلغ صحيح', 'error');
                    return;
                }

                txId = window.DB.addTreasuryTx({
                    branch, type, date, amount, paymentMethod, invoiceNo, notes
                });
            }

            const imageInput = document.getElementById('trImage');
            if (imageInput && imageInput.files.length > 0 && txId) {
                const file = imageInput.files[0];
                const reader = new FileReader();
                reader.onload = function(event) {
                    let img = new Image();
                    img.onload = function() {
                        const canvas = document.createElement('canvas');
                        let width = img.width;
                        let height = img.height;
                        const MAX = 800;
                        if (width > height && width > MAX) {
                            height *= MAX / width; width = MAX;
                        } else if (height > MAX) {
                            width *= MAX / height; height = MAX;
                        }
                        canvas.width = width;
                        canvas.height = height;
                        const ctx = canvas.getContext('2d');
                        ctx.drawImage(img, 0, 0, width, height);
                        window.DB.saveImage(txId, canvas.toDataURL('image/jpeg', 0.6))
                            .then(() => render())
                            .catch(console.error);
                    };
                    img.src = event.target.result;
                };
                reader.readAsDataURL(file);
            }

            window.showToast('تم تسجيل العملية بنجاح', 'success');
            
            // Reset fields
            document.getElementById('trCash').value = '0';
            document.getElementById('trVisa').value = '0';
            document.getElementById('trInsta').value = '0';
            document.getElementById('trVF73').value = '0';
            document.getElementById('trVF88').value = '0';
            document.getElementById('trAmount').value = '0';
            document.getElementById('trInvoice').value = '';
            document.getElementById('trNotes').value = '';
            
            updateStats();
            renderTable();
        });

        const btnCloseShift = document.getElementById('btnCloseShift');
        if (btnCloseShift) btnCloseShift.addEventListener('click', openCloseShiftModal);
        const btnViewClosings = document.getElementById('btnViewClosings');
        if (btnViewClosings) btnViewClosings.addEventListener('click', openClosingsHistoryModal);
        const btnTreasuryReport = document.getElementById('btnTreasuryReport');
        if (btnTreasuryReport) {
            btnTreasuryReport.addEventListener('click', () => {
                const mod = document.getElementById('treasuryReportModal');
                const filterFrom = document.getElementById('filterTrFrom')?.value;
                const filterTo = document.getElementById('filterTrTo')?.value;
                
                const repFrom = document.getElementById('repFromDate');
                const repTo = document.getElementById('repToDate');
                
                if (repFrom) {
                    if (filterFrom) {
                        repFrom.value = filterFrom;
                    } else if (!repFrom.value) {
                        const now = new Date();
                        const y = now.getFullYear();
                        const m = String(now.getMonth() + 1).padStart(2, '0');
                        repFrom.value = `${y}-${m}-01`;
                    }
                }
                
                if (repTo) {
                    if (filterTo) {
                        repTo.value = filterTo;
                    } else if (!repTo.value) {
                        repTo.value = new Date().toISOString().split('T')[0];
                    }
                }

                const repBrEl = document.getElementById('repBranch');
                if (repBrEl && window.DB.getActiveStore) repBrEl.value = window.DB.getActiveStore();
                mod.classList.remove('hidden');
                mod.classList.add('show');
            });
        }

        const btnApplyTrFilter = document.getElementById('btnApplyTrFilter');
        if (btnApplyTrFilter) {
            btnApplyTrFilter.addEventListener('click', () => {
                treasuryRenderLimit = 150;
                renderTable();
            });
        }

        const btnResetTrFilter = document.getElementById('btnResetTrFilter');
        if (btnResetTrFilter) {
            btnResetTrFilter.addEventListener('click', () => {
                treasuryRenderLimit = 150;
                const fFrom = document.getElementById('filterTrFrom');
                const fTo = document.getElementById('filterTrTo');
                const fType = document.getElementById('filterTrType');
                const fBranch = document.getElementById('filterTrBranch');
                if (fFrom) fFrom.value = '';
                if (fTo) fTo.value = '';
                if (fType) fType.value = 'all';
                if (fBranch) fBranch.value = 'all';
                renderTable();
            });
        }

        const fFrom = document.getElementById('filterTrFrom');
        const fTo = document.getElementById('filterTrTo');
        const fType = document.getElementById('filterTrType');
        const fBranch = document.getElementById('filterTrBranch');
        if (fFrom) fFrom.addEventListener('change', () => { treasuryRenderLimit = 150; renderTable(); });
        if (fTo) fTo.addEventListener('change', () => { treasuryRenderLimit = 150; renderTable(); });
        if (fType) fType.addEventListener('change', () => { treasuryRenderLimit = 150; renderTable(); });
        if (fBranch) fBranch.addEventListener('change', () => { treasuryRenderLimit = 150; renderTable(); });
    }

    function calculateBalances(branchFilter) {
        const activeBranch = branchFilter !== undefined ? branchFilter : (window.DB.getActiveStore ? window.DB.getActiveStore() : 'all');
        const trTxs = window.DB.getTreasuryTxs();
        const supTxs = window.DB.getSupplierTxs();

        let cash = 0, visa = 0, instapay = 0, vf73 = 0, vf88 = 0;
        let sales = 0, purchases = 0, expenses = 0;

        const matchesBranch = (tx) => (activeBranch === 'all' || (tx.branch || 'almahaba') === activeBranch);

        // حساب حركات الخزنة
        trTxs.forEach(tx => {
            if (!matchesBranch(tx)) return;
            if (tx.type === 'sales') {
                cash += tx.cash || 0;
                visa += tx.visa || 0;
                instapay += tx.instapay || 0;
                vf73 += tx.vf73 || 0;
                vf88 += tx.vf88 || 0;
                sales += tx.amount || 0;
            } else if (tx.type === 'sales_return') {
                cash -= tx.cash || 0;
                visa -= tx.visa || 0;
                instapay -= tx.instapay || 0;
                vf73 -= tx.vf73 || 0;
                vf88 -= tx.vf88 || 0;
                sales += tx.amount || 0;
            } else if (tx.type === 'expense' || tx.type === 'cash_out' || tx.type === 'employee_advance') {
                if (tx.paymentMethod === 'visa') visa -= tx.amount || 0;
                else if (tx.paymentMethod === 'instapay') instapay -= tx.amount || 0;
                else if (tx.paymentMethod === 'vf73') vf73 -= tx.amount || 0;
                else if (tx.paymentMethod === 'vf88') vf88 -= tx.amount || 0;
                else cash -= tx.amount || 0; 
                
                if (tx.type === 'expense' || tx.type === 'employee_advance') expenses += tx.amount || 0;
            } else if (tx.type === 'cash_in') {
                if (tx.paymentMethod === 'visa') visa += tx.amount || 0;
                else if (tx.paymentMethod === 'instapay') instapay += tx.amount || 0;
                else if (tx.paymentMethod === 'vf73') vf73 += tx.amount || 0;
                else if (tx.paymentMethod === 'vf88') vf88 += tx.amount || 0;
                else cash += tx.amount || 0;
            }
        });

        // خصم المدفوعات للموردين
        supTxs.forEach(tx => {
            if (tx.historical) return; // تجاهل الحركات التاريخية
            if (!matchesBranch(tx)) return;
            
            if (tx.type === 'payment') {
                if (tx.paymentMethod === 'visa') visa -= tx.amount || 0;
                else if (tx.paymentMethod === 'instapay') instapay -= tx.amount || 0;
                else if (tx.paymentMethod === 'vf73' || tx.paymentMethod === 'vodafone_73') vf73 -= tx.amount || 0;
                else if (tx.paymentMethod === 'vf88' || tx.paymentMethod === 'vodafone_88') vf88 -= tx.amount || 0;
                else if (tx.paymentMethod === 'cash') cash -= tx.amount || 0;
            } else if (tx.type === 'purchase') {
                purchases += tx.amount || 0;
            } else if (tx.type === 'sales_to_supplier') {
                sales += tx.amount || 0;
            }
        });

        return { cash, visa, instapay, vf73, vf88, sales, purchases, expenses };
    }

    function updateStats() {
        const activeStore = (window.DB && window.DB.getActiveStore) ? window.DB.getActiveStore() : 'all';
        const stats = calculateBalances(activeStore);
        const almahabaStats = calculateBalances('almahaba');
        const cheriStats = calculateBalances('cheri');
        const container = document.getElementById('treasuryStats');
        
        const storeLabel = activeStore === 'all' ? '🌐 مجمع' : (activeStore === 'cheri' ? '🍒 بيت الشيري' : '🏪 المحبة');

        container.innerHTML = `
            <div class="stat-card" style="padding:15px;">
                <div class="stat-info">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <h3 style="font-size:1rem; margin-bottom:5px;">💰 كاش</h3>
                        <small style="font-weight:bold; color: #0d9488;">${storeLabel}</small>
                    </div>
                    <p class="stat-value" style="color: #10b981; font-size:1.3rem; margin:4px 0;">${window.formatCurrency(stats.cash)}</p>
                    ${activeStore === 'all' ? `<small style="font-size:0.75rem; color:var(--text-muted); display:block;">المحبة: ${window.formatCurrency(almahabaStats.cash)} | شيري: ${window.formatCurrency(cheriStats.cash)}</small>` : ''}
                </div>
            </div>
            <div class="stat-card" style="padding:15px;">
                <div class="stat-info">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <h3 style="font-size:1rem; margin-bottom:5px;">💳 فيزا / بنك</h3>
                        <small style="font-weight:bold; color: #3b82f6;">${storeLabel}</small>
                    </div>
                    <p class="stat-value" style="color: #3b82f6; font-size:1.3rem; margin:4px 0;">${window.formatCurrency(stats.visa)}</p>
                    ${activeStore === 'all' ? `<small style="font-size:0.75rem; color:var(--text-muted); display:block;">المحبة: ${window.formatCurrency(almahabaStats.visa)} | شيري: ${window.formatCurrency(cheriStats.visa)}</small>` : ''}
                </div>
            </div>
            <div class="stat-card" style="padding:15px;">
                <div class="stat-info">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <h3 style="font-size:1rem; margin-bottom:5px;">⚡ انستا باي</h3>
                        <small style="font-weight:bold; color: #8b5cf6;">${storeLabel}</small>
                    </div>
                    <p class="stat-value" style="color: #8b5cf6; font-size:1.3rem; margin:4px 0;">${window.formatCurrency(stats.instapay)}</p>
                    ${activeStore === 'all' ? `<small style="font-size:0.75rem; color:var(--text-muted); display:block;">المحبة: ${window.formatCurrency(almahabaStats.instapay)} | شيري: ${window.formatCurrency(cheriStats.instapay)}</small>` : ''}
                </div>
            </div>
            <div class="stat-card" style="padding:15px;">
                <div class="stat-info">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <h3 style="font-size:1rem; margin-bottom:5px;">📱 فودافون كاش</h3>
                        <small style="font-weight:bold; color: #ef4444;">${storeLabel}</small>
                    </div>
                    <p class="stat-value" style="color: #ef4444; font-size:1.3rem; margin:4px 0;">${window.formatCurrency(stats.vf73 + stats.vf88)}</p>
                    ${activeStore === 'all' ? `<small style="font-size:0.75rem; color:var(--text-muted); display:block;">المحبة: ${window.formatCurrency(almahabaStats.vf73 + almahabaStats.vf88)} | شيري: ${window.formatCurrency(cheriStats.vf73 + cheriStats.vf88)}</small>` : ''}
                </div>
            </div>
        `;
    }

    function getMonthsForRange(from, to, txs) {
        if (from && to) {
            const start = new Date(from);
            const end = new Date(to);
            if (start > end) return [];
            const months = [];
            let cur = new Date(start.getFullYear(), start.getMonth(), 1);
            const last = new Date(end.getFullYear(), end.getMonth(), 1);
            while (cur <= last) {
                const y = cur.getFullYear();
                const m = String(cur.getMonth() + 1).padStart(2, '0');
                months.push(`${y}-${m}`);
                cur.setMonth(cur.getMonth() + 1);
            }
            return months;
        } else if (from) {
            const start = new Date(from);
            const end = new Date();
            const months = [];
            let cur = new Date(start.getFullYear(), start.getMonth(), 1);
            const last = new Date(end.getFullYear(), end.getMonth(), 1);
            while (cur <= last) {
                const y = cur.getFullYear();
                const m = String(cur.getMonth() + 1).padStart(2, '0');
                months.push(`${y}-${m}`);
                cur.setMonth(cur.getMonth() + 1);
            }
            return months;
        } else if (to) {
            return [to.substring(0, 7)];
        } else {
            const mSet = new Set();
            if (txs && txs.length > 0) {
                txs.forEach(t => {
                    if (t.date && t.date.length >= 7) mSet.add(t.date.substring(0, 7));
                });
            }
            if (mSet.size === 0) {
                const now = new Date();
                mSet.add(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
            }
            return Array.from(mSet).sort();
        }
    }

    function renderTable() {
        const trTxs = window.DB.getTreasuryTxs();
        const supTxs = window.DB.getSupplierTxs();
        const suppliers = window.DB.getSuppliers();
        const supMap = Object.create(null);
        for (let i = 0; i < suppliers.length; i++) {
            supMap[String(suppliers[i].id)] = suppliers[i].name;
        }

        // تجميع الحركات من الخزنة والموردين للعرض معاً
        let allTxs = [];
        
        trTxs.forEach(t => allTxs.push({...t, sortDate: new Date(t.date).getTime()}));
        
        supTxs.forEach(t => {
            if (t.historical) return; // تجاهل الحركات التاريخية
            const supName = supMap[String(t.supplierId)] || 'غير معروف';
            if (t.type === 'purchase') {
                allTxs.push({
                    ...t,
                    sortDate: new Date(t.date).getTime(),
                    type_override: 'مشتريات',
                    badge_color: '#ef4444',
                    notes: `مورد: ${supName} ${t.notes ? ' - '+t.notes : ''}`
                });
            } else if (t.type === 'payment') {
                allTxs.push({
                    ...t,
                    sortDate: new Date(t.date).getTime(),
                    type_override: 'دفعة مورد',
                    badge_color: '#f59e0b',
                    notes: `مورد: ${supName} ${t.notes ? ' - '+t.notes : ''}`
                });
            } else if (t.type === 'return') {
                allTxs.push({
                    ...t,
                    sortDate: new Date(t.date).getTime(),
                    type_override: 'مرتجع لمورد',
                    badge_color: '#8b5cf6',
                    notes: `مورد: ${supName} ${t.notes ? ' - '+t.notes : ''}`
                });
            }
        });

        // ترتيب تنازلي مربوط بالتواريخ
        allTxs.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.id - a.id));

        // تطبيق الفلاتر
        const filterFrom = document.getElementById('filterTrFrom')?.value;
        const filterTo = document.getElementById('filterTrTo')?.value;
        const filterType = document.getElementById('filterTrType')?.value;
        const filterBranch = document.getElementById('filterTrBranch')?.value || (window.DB.getActiveStore ? window.DB.getActiveStore() : 'all');
        if (filterBranch && filterBranch !== 'all') {
            allTxs = allTxs.filter(t => (t.branch || 'almahaba') === filterBranch);
        }

        if (filterFrom) allTxs = allTxs.filter(t => t.date >= filterFrom);
        if (filterTo) allTxs = allTxs.filter(t => t.date <= filterTo);
        if (filterType && filterType !== 'all') {
            allTxs = allTxs.filter(t => t.type === filterType);
        }

        // حساب إجمالي السيولة والمنصرف للعمليات المعروضة حالياً
        let liveSales = 0, liveReturns = 0, liveExpenses = 0, livePayments = 0;
        let liveCash = 0, liveVisa = 0, liveInstapay = 0, liveVF = 0;
        let liveSalaryPayoutLogged = 0;

        const isVFMethod = (m) => m === 'vf73' || m === 'vf88' || m === 'vodafone_73' || m === 'vodafone_88' || m === 'vodafone' || m === 'vodafone_cash';
        const isInstaMethod = (m) => m === 'instapay' || m === 'insta';
        const isVisaMethod = (m) => m === 'visa' || m === 'bank';

        allTxs.forEach(tx => {
            const amt = parseFloat(tx.amount || 0);
            const method = (tx.paymentMethod || 'cash').toLowerCase();

            if (tx.type === 'sales') {
                liveSales += amt;
                const c = parseFloat(tx.cash || 0);
                const v = parseFloat(tx.visa || 0);
                const i = parseFloat(tx.instapay || 0);
                const vf = parseFloat(tx.vf73 || 0) + parseFloat(tx.vf88 || 0);
                if (c || v || i || vf) {
                    liveCash += c; liveVisa += v; liveInstapay += i; liveVF += vf;
                } else {
                    if (isVisaMethod(method)) liveVisa += amt;
                    else if (isInstaMethod(method)) liveInstapay += amt;
                    else if (isVFMethod(method)) liveVF += amt;
                    else liveCash += amt;
                }
            } else if (tx.type === 'sales_return') {
                liveReturns += amt;
                const c = parseFloat(tx.cash || 0);
                const v = parseFloat(tx.visa || 0);
                const i = parseFloat(tx.instapay || 0);
                const vf = parseFloat(tx.vf73 || 0) + parseFloat(tx.vf88 || 0);
                if (c || v || i || vf) {
                    liveCash -= c; liveVisa -= v; liveInstapay -= i; liveVF -= vf;
                } else {
                    if (isVisaMethod(method)) liveVisa += amt;
                    else if (isInstaMethod(method)) liveInstapay += amt;
                    else if (isVFMethod(method)) liveVF += amt;
                    else liveCash -= amt;
                }
            } else if (tx.type === 'expense' || tx.type === 'employee_advance') {
                const isSalaryPayout = (tx.type === 'expense' && tx.notes && 
                    (tx.notes.includes('صرف صافي رواتب') || tx.notes.includes('صرف رواتب') || tx.notes.includes('رواتب الموظفين')));
                if (isSalaryPayout) {
                    liveSalaryPayoutLogged += amt;
                } else {
                    liveExpenses += amt;
                }
                
                if (isVisaMethod(method)) liveVisa -= amt;
                else if (isInstaMethod(method)) liveInstapay -= amt;
                else if (isVFMethod(method)) liveVF -= amt;
                else liveCash -= amt;
            } else if (tx.type === 'payment') {
                livePayments += amt;
                if (isVisaMethod(method)) liveVisa -= amt;
                else if (isInstaMethod(method)) liveInstapay -= amt;
                else if (isVFMethod(method)) liveVF -= amt;
                else liveCash -= amt;
            } else if (tx.type === 'return') {
                liveReturns += amt;
            }
        });

        // احتساب صافي الرواتب للشهر/الفترة المحددة
        let liveSalaries = 0;
        let isLiveSalaryLogged = false;

        if (liveSalaryPayoutLogged > 0) {
            liveSalaries = liveSalaryPayoutLogged;
            isLiveSalaryLogged = true;
        } else {
            const coveredM = getMonthsForRange(filterFrom, filterTo, allTxs);
            coveredM.forEach(m => {
                if (window.DB && window.DB.calculateMonthSalaries) {
                    const cal = window.DB.calculateMonthSalaries(m, filterBranch);
                    if (cal.hasData) {
                        liveSalaries += cal.totalNet;
                    }
                }
            });
            if (liveSalaries > 0) {
                // خصم الرواتب المستحقة من الكاش لتسوية السيولة النقدية المعروضة
                liveCash -= liveSalaries;
            }
        }

        const liveTotalOutflow = liveExpenses + livePayments + liveReturns + liveSalaries;
        const liveNetLiquidity = liveSales - liveTotalOutflow;

        const summaryContainer = document.getElementById('treasuryFilterSummary');
        if (summaryContainer) {
            summaryContainer.style.display = 'flex';
            const isPositive = liveNetLiquidity >= 0;
            const netColor = isPositive ? '#10b981' : '#ef4444';
            const filterLabel = (filterFrom || filterTo) 
                ? `الفترة المحددة: من ${filterFrom || 'البداية'} إلى ${filterTo || 'الآن'}` 
                : 'ملخص العمليات الحالية';

            summaryContainer.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center; width:100%; flex-wrap:wrap; gap:12px;">
                    <div style="display:flex; align-items:center; gap:8px;">
                        <span style="font-weight:700; color:var(--text-primary); font-size:0.95rem;">
                            <i class="fas fa-chart-line" style="color:var(--primary);"></i> ${filterLabel}
                        </span>
                        ${(filterFrom || filterTo || (filterType && filterType !== 'all')) ? '<span class="badge" style="background:var(--primary); font-size:0.75rem;">تصفية نشطة</span>' : ''}
                    </div>

                    <div style="display:flex; gap:12px; align-items:center; flex-wrap:wrap;">
                        <span style="font-size:0.9rem; color:#10b981;">
                            <strong>مبيعات:</strong> ${window.formatCurrency(liveSales)}
                        </span>
                        <span style="font-size:0.9rem; color:#ef4444;">
                            <strong>مصروفات ودفعات ومرتجع:</strong> ${window.formatCurrency(liveExpenses + livePayments + liveReturns)}
                        </span>
                        ${liveSalaries > 0 ? `
                        <span style="font-size:0.9rem; color:#b45309; background:#fef3c7; padding:2px 8px; border-radius:6px; font-weight:bold;">
                            <strong>صافي الرواتب ${isLiveSalaryLogged ? 'المنصرفة' : 'المستحقة'}:</strong> ${window.formatCurrency(liveSalaries)}
                        </span>` : ''}
                        <div style="background:${netColor}; color:#fff; padding:6px 14px; border-radius:8px; font-weight:bold; font-size:1.05rem; box-shadow:0 2px 6px rgba(0,0,0,0.15);">
                            صافي السيولة للفترة: ${window.formatCurrency(liveNetLiquidity)}
                        </div>
                    </div>

                    <div style="width:100%; border-top:1px dashed rgba(99,102,241,0.2); padding-top:6px; margin-top:4px; display:flex; justify-content:flex-end; gap:15px; font-size:0.85rem; color:var(--text-muted); flex-wrap:wrap;">
                        <span>صافي كاش: <strong style="color:var(--text-primary);">${window.formatCurrency(liveCash)}</strong></span>
                        <span>صافي فيزا: <strong style="color:var(--text-primary);">${window.formatCurrency(liveVisa)}</strong></span>
                        <span>صافي انستا باي: <strong style="color:var(--text-primary);">${window.formatCurrency(liveInstapay)}</strong></span>
                        <span>صافي فودافون كاش: <strong style="color:var(--text-primary);">${window.formatCurrency(liveVF)}</strong></span>
                    </div>
                </div>
            `;
        }

        const tbody = document.getElementById('treasuryTableBody');
        
        const typeLabels = {
            sales: '<span class="badge" style="background:#10b981">مبيعات</span>',
            sales_return: '<span class="badge" style="background:#f59e0b">مرتجع مبيعات</span>',
            expense: '<span class="badge" style="background:#ef4444">مصروفات</span>',
            employee_advance: '<span class="badge" style="background:#eab308">سلفة موظف</span>',
            cash_in: '<span class="badge" style="background:#3b82f6">إيداع / إيراد</span>',
            cash_out: '<span class="badge" style="background:#6b7280">سحب نقدي</span>'
        };

        const paymentMethodNames = {
            cash: 'كاش',
            visa: 'فيزا',
            instapay: 'انستا باي',
            vf73: 'فودافون 73',
            vodafone_73: 'فودافون 73',
            vf88: 'فودافون 88',
            vodafone_88: 'فودافون 88',
            deferred: 'آجل'
        };

        if (allTxs.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" class="text-center">لا توجد عمليات مسجلة</td></tr>';
            return;
        }

        const visibleTxs = allTxs.slice(0, treasuryRenderLimit);
        const remainingCount = allTxs.length - visibleTxs.length;

        const rowsHtml = visibleTxs.map(tx => {
            let typeHtml = tx.type_override ? `<span class="badge" style="background:${tx.badge_color}">${tx.type_override}</span>` : (typeLabels[tx.type] || tx.type);
            
            let details = '';
            if (tx.type === 'sales' || tx.type === 'sales_return') {
                let parts = [];
                if (tx.cash) parts.push(`كاش: ${tx.cash}`);
                if (tx.visa) parts.push(`فيزا: ${tx.visa}`);
                if (tx.instapay) parts.push(`انستا: ${tx.instapay}`);
                if (tx.vf73) parts.push(`V73: ${tx.vf73}`);
                if (tx.vf88) parts.push(`V88: ${tx.vf88}`);
                details = parts.join(' | ');
            } else {
                details = paymentMethodNames[tx.paymentMethod] || 'كاش';
            }

            return `
            <tr>
                <td>${tx.date}</td>
<td>${(tx.branch === 'cheri') ? '<span class="badge badge-cheri">🍒 بيت الشيري</span>' : '<span class="badge badge-almahaba">🏪 المحبة</span>'}</td>
                <td>${typeHtml}</td>
                <td><strong>${window.formatCurrency(tx.amount)}</strong></td>
                <td><small>${details}</small></td>
                <td>${tx.invoiceNo ? '<strong>رقم: </strong>' + tx.invoiceNo + '<br>' : ''}${tx.notes || '-'}</td>
                <td><span class="text-muted" style="font-size:0.85em;">${tx.createdBy || '-'}</span></td>
                <td style="text-align:center; white-space:nowrap;">
                    <button class="btn btn-sm btn-info" onclick="window.Treasury.viewAttachment('${tx.id}')" title="عرض المرفق" style="padding: 4px 8px; margin-left: 5px;"><i class="fas fa-image"></i></button>
                    <button class="btn btn-sm btn-warning" onclick="window.Treasury.editTx('${tx.id}')" title="تعديل" style="padding: 4px 8px; margin-left: 5px;"><i class="fas fa-edit"></i></button>
                    <button class="btn btn-sm btn-danger" onclick="window.Treasury.deleteTx('${tx.id}')" title="حذف" style="padding: 4px 8px;"><i class="fas fa-trash"></i></button>
                </td>
            </tr>
            `;
        }).join('');

        const moreRowHtml = remainingCount > 0 ? `
            <tr id="treasuryShowMoreRow">
                <td colspan="8" style="text-align:center; padding:14px;">
                    <button type="button" class="btn btn-secondary" id="btnTreasuryShowMore" style="font-weight:700;">
                        ⬇️ عرض المزيد (+${Math.min(200, remainingCount)} عملية — معروض ${visibleTxs.length} من ${allTxs.length}، متبقي ${remainingCount})
                    </button>
                </td>
            </tr>
        ` : '';

        tbody.innerHTML = rowsHtml + moreRowHtml;

        const btnMore = document.getElementById('btnTreasuryShowMore');
        if (btnMore) {
            btnMore.addEventListener('click', () => {
                treasuryRenderLimit += 200;
                renderTable();
            });
        }
    }

    function generateAndPrintReport(fromDate, toDate, includeSuppliersDebt = true, includeSalaries = true, reportBranch = 'all') {
        const trTxs = window.DB.getTreasuryTxs();
        const supTxs = window.DB.getSupplierTxs();
        const suppliers = window.DB.getSuppliers();
        const supMap = Object.create(null);
        for (let i = 0; i < suppliers.length; i++) {
            supMap[String(suppliers[i].id)] = suppliers[i].name;
        }

        // تجميع كل الحركات
        let allTxs = [];
        trTxs.forEach(t => allTxs.push({...t, sortDate: new Date(t.date).getTime()}));
        supTxs.forEach(t => {
            if (t.historical) return; // تجاهل الحركات التاريخية
            const supName = supMap[String(t.supplierId)] || 'غير معروف';
            if (t.type === 'purchase') {
                allTxs.push({...t, sortDate: new Date(t.date).getTime(), type_override: 'مشتريات', notes: `مورد: ${supName} ${t.notes ? ' - '+t.notes : ''}`});
            } else if (t.type === 'payment') {
                allTxs.push({...t, sortDate: new Date(t.date).getTime(), type_override: 'دفعة مورد', notes: `مورد: ${supName} ${t.notes ? ' - '+t.notes : ''}`});
            } else if (t.type === 'return') {
                allTxs.push({...t, sortDate: new Date(t.date).getTime(), type_override: 'مرتجع لمورد', notes: `مورد: ${supName} ${t.notes ? ' - '+t.notes : ''}`});
            } else if (t.type === 'sales_to_supplier') {
                allTxs.push({...t, sortDate: new Date(t.date).getTime(), type_override: 'مبيعات لمورد', notes: `مورد: ${supName} ${t.notes ? ' - '+t.notes : ''}`});
            }
        });

        // تصفية حسب التاريخ والفرع بدقة
        const filteredTxs = allTxs.filter(t => {
            if (!t.date) return false;
            if (fromDate && t.date < fromDate) return false;
            if (toDate && t.date > toDate) return false;
            if (reportBranch && reportBranch !== 'all' && (t.branch || 'almahaba') !== reportBranch) return false;
            return true;
        });
        // ترتيب الحركات في التقرير بالتاريخ تصاعدياً
        filteredTxs.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.id - b.id));

        // حسابات الحركة وصافي السيولة للفترة المحددة بدقة تامة
        let totalSales = 0;              // إجمالي المبيعات
        let totalReturns = 0;            // إجمالي المرتجعات (عملاء + موردين)
        let totalSalesReturns = 0;       // مرتجعات مبيعات (من العملاء)
        let totalSupplierReturns = 0;    // مرتجعات بضاعة للموردين
        let totalExpenses = 0;           // إجمالي المصروفات الكلية
        let totalGeneralExpenses = 0;    // المصروفات العامة (بدون الرواتب المنصرفة كحركة)
        let totalSupplierPayments = 0;   // دفعات مسددة للموردين
        let totalPurchases = 0;          // إجمالي فواتير المشتريات
        let totalCashIn = 0;             // إيداع نقدية أخرى
        let totalCashOut = 0;            // سحب نقدي آخر
        let loggedSalaryPayoutAmount = 0; // رواتب تم صرفها وتسجيلها بحركة خزنة بالفعل

        let periodCash = 0;
        let periodVisa = 0;
        let periodInstapay = 0;
        let periodVF = 0;

        const isVFMethod = (m) => m === 'vf73' || m === 'vf88' || m === 'vodafone_73' || m === 'vodafone_88' || m === 'vodafone' || m === 'vodafone_cash';
        const isInstaMethod = (m) => m === 'instapay' || m === 'insta';
        const isVisaMethod = (m) => m === 'visa' || m === 'bank';

        const mahabaHist = (reportBranch === 'almahaba' || reportBranch === 'all') ? (window.DB.get('mahaba_monthly_analytics') || []) : [];
        const cheriHist = (reportBranch === 'cheri' || reportBranch === 'all') ? (window.DB.get('cheri_monthly_analytics') || []) : [];
        const MAHABA_CUTOFF = '2026-11-30';
        const CHERI_CUTOFF = '2026-11-30';

        // تحديد الشهور التي يغطيها التقرير بالكامل من الشيتات المجمعة (لتطابق التقرير المالي مع المخزن والاستثمار والداشبورد)
        const isFullMonthCovered = (m) => {
            const startOk = !fromDate || fromDate <= `${m}-01`;
            const endOk = !toDate || toDate >= `${m}-27`;
            return startOk && endOk;
        };
        const mahabaHistMonths = new Set(mahabaHist.filter(h => isFullMonthCovered(h.month)).map(h => h.month));
        const cheriHistMonths = new Set(cheriHist.filter(h => isFullMonthCovered(h.month)).map(h => h.month));

        mahabaHist.forEach(mh => {
            if (!mahabaHistMonths.has(mh.month)) return;
            totalSales += parseFloat(mh.sales) || 0;
            totalReturns += parseFloat(mh.returns) || 0;
            totalSalesReturns += parseFloat(mh.returns) || 0;
            totalPurchases += parseFloat(mh.purchases) || 0;
        });
        cheriHist.forEach(ch => {
            if (!cheriHistMonths.has(ch.month)) return;
            totalSales += parseFloat(ch.sales) || 0;
            totalReturns += parseFloat(ch.returns) || 0;
            totalSalesReturns += parseFloat(ch.returns) || 0;
        });

        filteredTxs.forEach(tx => {
            const amt = parseFloat(tx.amount || 0);
            const method = (tx.paymentMethod || 'cash').toLowerCase();
            const b = tx.branch || 'almahaba';
            const mKey = (tx.date || '').slice(0, 7);
            const isMahabaHistTx = b === 'almahaba' && mahabaHistMonths.has(mKey) && (tx.date || '') <= MAHABA_CUTOFF;
            const isCheriHistTx = b === 'cheri' && cheriHistMonths.has(mKey) && (tx.date || '') <= CHERI_CUTOFF;
            const skipSalesRetForHist = isMahabaHistTx || isCheriHistTx;

            if (tx.type === 'sales') {
                if (!skipSalesRetForHist) totalSales += amt;
                const c = parseFloat(tx.cash || 0);
                const v = parseFloat(tx.visa || 0);
                const i = parseFloat(tx.instapay || 0);
                const vf = parseFloat(tx.vf73 || 0) + parseFloat(tx.vf88 || 0);
                if (c || v || i || vf) {
                    periodCash += c; periodVisa += v; periodInstapay += i; periodVF += vf;
                } else {
                    if (isVisaMethod(method)) periodVisa += amt;
                    else if (isInstaMethod(method)) periodInstapay += amt;
                    else if (isVFMethod(method)) periodVF += amt;
                    else periodCash += amt;
                }
            } else if (tx.type === 'sales_return') {
                if (!skipSalesRetForHist) {
                    totalReturns += amt;
                    totalSalesReturns += amt;
                }
                const c = parseFloat(tx.cash || 0);
                const v = parseFloat(tx.visa || 0);
                const i = parseFloat(tx.instapay || 0);
                const vf = parseFloat(tx.vf73 || 0) + parseFloat(tx.vf88 || 0);
                if (c || v || i || vf) {
                    periodCash -= c; periodVisa -= v; periodInstapay -= i; periodVF -= vf;
                } else {
                    if (isVisaMethod(method)) periodVisa -= amt;
                    else if (isInstaMethod(method)) periodInstapay -= amt;
                    else if (isVFMethod(method)) periodVF -= amt;
                    else periodCash -= amt;
                }
            } else if (tx.type === 'expense' || tx.type === 'employee_advance') {
                const isSalaryPayout = (tx.type === 'expense' && tx.notes && 
                    (tx.notes.includes('صرف صافي رواتب') || tx.notes.includes('صرف رواتب') || tx.notes.includes('رواتب الموظفين')));
                if (isSalaryPayout) {
                    loggedSalaryPayoutAmount += amt;
                } else {
                    totalGeneralExpenses += amt;
                }
                totalExpenses += amt;

                if (isVisaMethod(method)) periodVisa -= amt;
                else if (isInstaMethod(method)) periodInstapay -= amt;
                else if (isVFMethod(method)) periodVF -= amt;
                else periodCash -= amt;
            } else if (tx.type === 'payment') {
                totalSupplierPayments += amt;
                if (isVisaMethod(method)) periodVisa -= amt;
                else if (isInstaMethod(method)) periodInstapay -= amt;
                else if (isVFMethod(method)) periodVF -= amt;
                else periodCash -= amt;
            } else if (tx.type === 'return') {
                if (!skipSalesRetForHist) totalReturns += amt;
                totalSupplierReturns += amt;
            } else if (tx.type === 'purchase') {
                if (!isMahabaHistTx) totalPurchases += amt;
            } else if (tx.type === 'cash_in') {
                totalCashIn += amt;
                if (isVisaMethod(method)) periodVisa += amt;
                else if (isInstaMethod(method)) periodInstapay += amt;
                else if (isVFMethod(method)) periodVF += amt;
                else periodCash += amt;
            } else if (tx.type === 'cash_out') {
                totalCashOut += amt;
                if (isVisaMethod(method)) periodVisa -= amt;
                else if (isInstaMethod(method)) periodInstapay -= amt;
                else if (isVFMethod(method)) periodVF -= amt;
                else periodCash -= amt;
            } else if (tx.type === 'sales_to_supplier') {
                if (!skipSalesRetForHist) totalSales += amt;
            }
        });
        // حساب الرواتب المستحقة من شيت المرتبات للشهور المغطاة في الفترة
        const coveredMonths = getMonthsForRange(fromDate, toDate, filteredTxs);
        let periodCalculatedNetSalaries = 0;
        let periodCalculatedBaseSalaries = 0;
        let periodCalculatedDeductions = 0;
        let periodCalculatedAdvances = 0;
        let periodCalculatedOvertime = 0;
        let periodCalculatedBonus = 0;

        coveredMonths.forEach(m => {
            if (window.DB && window.DB.calculateMonthSalaries) {
                const cal = window.DB.calculateMonthSalaries(m, reportBranch);
                if (cal.hasData) {
                    periodCalculatedNetSalaries += cal.totalNet;
                    periodCalculatedBaseSalaries += cal.totalBase;
                    periodCalculatedDeductions += (cal.totalAbsenceDeduction + cal.totalLateDeduction + cal.totalLeaveDeduction);
                    periodCalculatedAdvances += (cal.totalAdvances + cal.totalPaidBonus);
                    periodCalculatedOvertime += cal.totalOvertimeAllowance;
                    periodCalculatedBonus += cal.totalBonus;
                }
            }
        });

        // تحديد صافي الرواتب الفعلي الذي سيخصم من السيولة
        let effectivePeriodSalaries = 0;
        let isSalariesPreLogged = false;

        if (loggedSalaryPayoutAmount > 0) {
            effectivePeriodSalaries = loggedSalaryPayoutAmount;
            isSalariesPreLogged = true;
        } else if (includeSalaries && periodCalculatedNetSalaries > 0) {
            effectivePeriodSalaries = periodCalculatedNetSalaries;
            isSalariesPreLogged = false;
            // خصم الرواتب المستحقة من الكاش للفترة لضبط صافي السيولة الكاش
            periodCash -= effectivePeriodSalaries;
        }

        // إجمالي المنصرف للفترة: (مصروفات عامة + دفعات موردين + مرتجعات مبيعات + مسحوبات + صافي رواتب الموظفين)
        const totalPeriodOutflow = totalSupplierPayments + totalGeneralExpenses + totalSalesReturns + totalCashOut + effectivePeriodSalaries;
        // إجمالي الإيرادات للفترة
        const totalPeriodInflow = totalSales + totalCashIn;
        // صافي السيولة النقدية للفترة المحددة
        const netPeriodLiquidity = totalPeriodInflow - totalPeriodOutflow;

        // حساب إجمالي ديون الموردين والعملاء بحسب الفرع المحدد
        let totalSupplierDebt = 0;
        let totalSupplierDebtAlmahaba = 0;
        let totalSupplierDebtCheri = 0;
        const allSuppliers = window.DB.getSuppliers();
        allSuppliers.forEach(sup => {
            const pb = window.DB.getPartnerBalances ? window.DB.getPartnerBalances(sup.id) : { almahaba: 0, cheri: 0, total: 0 };
            if (pb.almahaba > 0) totalSupplierDebtAlmahaba += pb.almahaba;
            if (pb.cheri > 0) totalSupplierDebtCheri += pb.cheri;
            if (reportBranch === 'almahaba') {
                if (pb.almahaba > 0) totalSupplierDebt += pb.almahaba;
            } else if (reportBranch === 'cheri') {
                if (pb.cheri > 0) totalSupplierDebt += pb.cheri;
            } else {
                if (pb.total > 0) totalSupplierDebt += pb.total;
            }
        });

        const currentStats = calculateBalances(reportBranch);
        const totalCurrentTreasury = currentStats.cash + currentStats.visa + currentStats.instapay + currentStats.vf73 + currentStats.vf88;

        const isNetPositive = netPeriodLiquidity >= 0;
        const netBgColor = isNetPositive ? '#ecfdf5' : '#fef2f2';
        const netBorderColor = isNetPositive ? '#10b981' : '#ef4444';
        const netTextColor = isNetPositive ? '#059669' : '#dc2626';
        const netStatusLabel = isNetPositive ? 'فائض سيولة نقدي للفترة' : 'عجز نقدي للفترة';

        const typeLabels = {
            sales: 'مبيعات', sales_return: 'مرتجع مبيعات', expense: 'مصروفات', employee_advance: 'سلفة موظف', cash_in: 'إيداع / إيراد', cash_out: 'سحب نقدي'
        };

        const paymentMethodNames = {
            cash: 'كاش', visa: 'فيزا', instapay: 'انستا باي', vf73: 'فودافون 73', vodafone_73: 'فودافون 73', vf88: 'فودافون 88', vodafone_88: 'فودافون 88', deferred: 'آجل'
        };

        const branchHeaderTitle = (reportBranch === 'cheri')
            ? 'محل بيت الشيري لقطع الغيار'
            : (reportBranch === 'almahaba')
                ? 'محل المحبة لقطع الغيار'
                : 'شركة المحبة لقطع الغيار & بيت الشيري';
        const branchHeaderSubtitle = `تقرير حركة الخزنة وصافي السيولة النقدية للفترة ${reportBranch === 'all' ? '(تقرير مالي مجمع لكافة الفروع)' : (reportBranch === 'cheri' ? '(فرع بيت الشيري)' : '(فرع المحبة)')}`;

        const printHtml = `
            <style>
                .treasury-print-wrapper {
                    direction: rtl;
                    text-align: right;
                    width: 100%;
                    margin: 0 auto;
                    font-family: 'Cairo', sans-serif;
                    color: #111;
                    background: #fff;
                    font-size: 13px;
                }
                .treasury-print-wrapper .header { text-align: center; border-bottom: 3px solid #1e293b; padding-bottom: 12px; margin-bottom: 18px; }
                .treasury-print-wrapper .header h1 { margin: 0; font-size: 24px; color: #0f172a; font-weight: 800; }
                .treasury-print-wrapper .header h2 { margin: 4px 0; font-size: 16px; color: #475569; }
                .treasury-print-wrapper .header .meta { display: flex; justify-content: space-between; margin-top: 12px; font-weight: 600; font-size: 13px; color: #334155; }
                
                .treasury-print-wrapper .hero-net-box {
                    background: ${netBgColor};
                    border: 2px solid ${netBorderColor};
                    border-radius: 8px;
                    padding: 12px 16px;
                    margin-bottom: 16px;
                    text-align: center;
                }
                .treasury-print-wrapper .hero-net-title {
                    font-size: 13px;
                    font-weight: 700;
                    color: #475569;
                    margin-bottom: 4px;
                }
                .treasury-print-wrapper .hero-net-val {
                    font-size: 26px;
                    font-weight: 900;
                    color: ${netTextColor};
                    margin-bottom: 4px;
                }
                .treasury-print-wrapper .hero-net-formula {
                    font-size: 11px;
                    color: #64748b;
                    margin-bottom: 10px;
                    padding-top: 4px;
                    border-top: 1px dashed ${netBorderColor};
                }
                .treasury-print-wrapper .net-breakdown-grid {
                    display: flex;
                    justify-content: space-around;
                    flex-wrap: wrap;
                    gap: 8px;
                    background: #fff;
                    padding: 8px;
                    border-radius: 6px;
                    border: 1px solid #cbd5e1;
                }
                .treasury-print-wrapper .net-breakdown-item {
                    flex: 1;
                    min-width: 90px;
                    text-align: center;
                }
                .treasury-print-wrapper .net-breakdown-item span {
                    display: block;
                    font-size: 11px;
                    color: #64748b;
                }
                .treasury-print-wrapper .net-breakdown-item strong {
                    font-size: 13px;
                    color: #0f172a;
                }

                .treasury-print-wrapper .summary-container { display: flex; gap: 15px; margin-bottom: 18px; }
                .treasury-print-wrapper .summary-box { flex: 1; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; background: #fff; }
                .treasury-print-wrapper .summary-box h3 { margin: 0; padding: 8px 12px; background: #f1f5f9; border-bottom: 1px solid #cbd5e1; font-size: 14px; text-align: center; color: #1e293b; }
                .treasury-print-wrapper .summary-content { padding: 8px 12px; }
                .treasury-print-wrapper .summary-row { display: flex; justify-content: space-between; margin-bottom: 6px; border-bottom: 1px dashed #e2e8f0; padding-bottom: 3px; font-size: 12.5px; }
                .treasury-print-wrapper .summary-row:last-child { border-bottom: none; margin-bottom: 0; padding-bottom: 0; }
                
                .treasury-print-wrapper table { width: 100%; border-collapse: collapse; margin-top: 10px; table-layout: fixed; }
                .treasury-print-wrapper th, .treasury-print-wrapper td { border: 1px solid #cbd5e1; padding: 8px 6px; text-align: right; word-wrap: break-word; font-size: 12px; }
                .treasury-print-wrapper th { background-color: #f8fafc; font-weight: 700; color: #0f172a; }
                
                .treasury-print-wrapper tr:nth-child(even) { background-color: #f8fafc; }
                .treasury-print-wrapper .amount { font-weight: bold; }
            </style>
            <div class="treasury-print-wrapper">
                <div class="header">
                    <h1>${branchHeaderTitle}</h1>
                    <h2>${branchHeaderSubtitle}</h2>
                    <div class="meta">
                        <div>📅 الفترة: <strong>${fromDate || 'البداية'}</strong> إلى <strong>${toDate || 'اليوم'}</strong></div>
                        <div>🖨️ تاريخ الطباعة: <strong>${new Date().toLocaleDateString('ar-EG')} - ${new Date().toLocaleTimeString('ar-EG', {hour:'2-digit', minute:'2-digit'})}</strong></div>
                    </div>
                </div>

                <!-- 1. الصندوق الرئيسي: صافي سيولة الفترة المحددة -->
                <div class="hero-net-box">
                    <div class="hero-net-title">صافي سيولة الفترة المحددة (الفائض / العجز بعد خصم المصروفات ودفعات الموردين والمرتجعات والرواتب)</div>
                    <div class="hero-net-val">
                        ${window.formatCurrency(netPeriodLiquidity)}
                        <span style="font-size: 13px; font-weight: 600; color: #64748b;">(${netStatusLabel})</span>
                    </div>
                    <div class="hero-net-formula">
                        المعادلة: إجمالي المبيعات (${window.formatCurrency(totalSales)}) - إجمالي المنصرف للفترة (${window.formatCurrency(totalPeriodOutflow)}) [مصروفات عامة ${window.formatCurrency(totalGeneralExpenses)} + دفعات موردين ${window.formatCurrency(totalSupplierPayments)} + مرتجعات ${window.formatCurrency(totalSalesReturns)} + صافي رواتب ${window.formatCurrency(effectivePeriodSalaries)}]
                    </div>
                    <div class="net-breakdown-grid">
                        <div class="net-breakdown-item">
                            <span>صافي كاش الفترة:</span>
                            <strong>${window.formatCurrency(periodCash)}</strong>
                        </div>
                        <div class="net-breakdown-item">
                            <span>صافي فيزا / بنك:</span>
                            <strong>${window.formatCurrency(periodVisa)}</strong>
                        </div>
                        <div class="net-breakdown-item">
                            <span>صافي انستا باي:</span>
                            <strong>${window.formatCurrency(periodInstapay)}</strong>
                        </div>
                        <div class="net-breakdown-item">
                            <span>صافي فودافون كاش:</span>
                            <strong>${window.formatCurrency(periodVF)}</strong>
                        </div>
                    </div>
                </div>

                <!-- 2. الصناديق التفصيلية: حركة الفترة وموقف الموردين والرواتب + رصيد الخزنة الفعلي الحالي -->
                <div class="summary-container">
                    <div class="summary-box">
                        <h3>تفاصيل حركة الفترة وموقف الموردين والرواتب</h3>
                        <div class="summary-content">
                            <div class="summary-row"><span>إجمالي المبيعات (+):</span> <strong style="color: #10b981;">${window.formatCurrency(totalSales)}</strong></div>
                            <div class="summary-row"><span>مرتجعات المبيعات (-):</span> <strong style="color: #f59e0b;">${window.formatCurrency(totalSalesReturns)}</strong></div>
                            <div class="summary-row"><span>إجمالي المصروفات العامة (-):</span> <strong style="color: #ef4444;">${window.formatCurrency(totalGeneralExpenses)}</strong></div>
                            <div class="summary-row"><span>دفعات مسددة للموردين (-):</span> <strong style="color: #ef4444;">${window.formatCurrency(totalSupplierPayments)}</strong></div>
                            ${effectivePeriodSalaries > 0 ? `
                            <div class="summary-row" style="background:#fef3c7; padding: 4px 6px; font-weight:bold; border-radius:4px; margin-top:2px;">
                                <span>صافي الرواتب المستحقة للفترة (-):</span>
                                <strong style="color:#b45309;">${window.formatCurrency(effectivePeriodSalaries)}</strong>
                            </div>
                            <div style="font-size:11px; color:#6b7280; padding:2px 6px; margin-bottom:4px;">
                                [أساسي ${window.formatCurrency(periodCalculatedBaseSalaries)} + حوافز ${window.formatCurrency(periodCalculatedBonus)} + إضافي ${window.formatCurrency(periodCalculatedOvertime)} - سلف ${window.formatCurrency(periodCalculatedAdvances)} - خصومات ${window.formatCurrency(periodCalculatedDeductions)}]
                                ${isSalariesPreLogged ? '<span style="color:#059669; font-weight:bold;">(مسجلة بالخزنة)</span>' : '<span style="color:#d97706; font-weight:bold;">(محسوبة من شيت المرتبات)</span>'}
                            </div>` : ''}
                            ${totalCashIn > 0 ? `<div class="summary-row"><span>إيداعات أخرى (+):</span> <strong style="color: #10b981;">${window.formatCurrency(totalCashIn)}</strong></div>` : ''}
                            ${totalCashOut > 0 ? `<div class="summary-row"><span>مسحوبات أخرى (-):</span> <strong style="color: #ef4444;">${window.formatCurrency(totalCashOut)}</strong></div>` : ''}
                            <div class="summary-row" style="background:#f1f5f9; padding: 6px 8px; font-weight:bold; border-radius:4px; margin-top:6px;">
                                <span>إجمالي المنصرف للفترة:</span>
                                <strong style="color:#dc2626;">${window.formatCurrency(totalPeriodOutflow)}</strong>
                            </div>
                            <div class="summary-row" style="background:#ecfdf5; padding: 6px 8px; font-weight:bold; border-radius:4px; margin-top:4px;">
                                <span>صافي السيولة الناتجة عن الفترة:</span>
                                <strong style="color:${netTextColor};">${window.formatCurrency(netPeriodLiquidity)}</strong>
                            </div>
                            ${includeSuppliersDebt ? `
                            <div class="summary-row" style="margin-top:10px; padding-top:6px; border-top:1px solid #cbd5e1;">
                                <span>إجمالي ديون الموردين حتى الآن:</span>
                                <strong style="color: #e11d48;">${window.formatCurrency(totalSupplierDebt)}</strong>
                            </div>
                            ${reportBranch === 'all' ? `
                            <div style="font-size:11px; color:#64748b; padding:2px 6px;">
                                (ديون المحبة: ${window.formatCurrency(totalSupplierDebtAlmahaba)} | ديون بيت الشيري: ${window.formatCurrency(totalSupplierDebtCheri)})
                            </div>` : ''}
                            ` : ''}
                        </div>
                    </div>

                    <div class="summary-box">
                        <h3>أرصدة الخزنة الفعلية التراكمية الحالية</h3>
                        <div class="summary-content">
                            <div class="summary-row"><span>الرصيد النقدي (كاش):</span> <strong style="color:#10b981;">${window.formatCurrency(currentStats.cash)}</strong></div>
                            <div class="summary-row"><span>حساب البنك / فيزا:</span> <strong style="color:#3b82f6;">${window.formatCurrency(currentStats.visa)}</strong></div>
                            <div class="summary-row"><span>محفظة انستا باي:</span> <strong style="color:#8b5cf6;">${window.formatCurrency(currentStats.instapay)}</strong></div>
                            <div class="summary-row"><span>فودافون كاش (73):</span> <strong style="color:#ef4444;">${window.formatCurrency(currentStats.vf73)}</strong></div>
                            <div class="summary-row"><span>فودافون كاش (88):</span> <strong style="color:#ef4444;">${window.formatCurrency(currentStats.vf88)}</strong></div>
                            <div class="summary-row" style="background:#f8fafc; font-weight:800; font-size:14px; margin-top:8px; padding:8px 8px; border-radius:4px; border:1px solid #cbd5e1;">
                                <span>إجمالي رصيد الخزنة الفعلي الحالي:</span>
                                <strong style="color:#0f172a;">${window.formatCurrency(totalCurrentTreasury)}</strong>
                            </div>
                            ${includeSuppliersDebt ? `
                            <div class="summary-row" style="margin-top:8px; padding:6px 8px; background:#fff1f2; border:1px dashed #f43f5e; border-radius:4px;">
                                <span>السيولة المتبقية بعد سداد ديون الموردين:</span>
                                <strong style="color:${(totalCurrentTreasury - totalSupplierDebt) >= 0 ? '#059669' : '#dc2626'};">${window.formatCurrency(totalCurrentTreasury - totalSupplierDebt)}</strong>
                            </div>` : ''}
                        </div>
                    </div>
                </div>

                <!-- 2.5 ملخص الأداء الشهري (شهر بشهر) -->
                ${(() => {
                    const monthly = {};
                    filteredTxs.forEach(t => {
                        const mKey = (t.date || '').slice(0, 7);
                        if (!mKey) return;
                        if (!monthly[mKey]) monthly[mKey] = { sales: 0, returns: 0, purchases: 0, payments: 0, expenses: 0 };
                        const a = parseFloat(t.amount || 0);
                        if (t.type === 'sales') monthly[mKey].sales += a;
                        else if (t.type === 'sales_return') monthly[mKey].returns += a;
                        else if (t.type === 'purchase') monthly[mKey].purchases += a;
                        else if (t.type === 'payment') monthly[mKey].payments += a;
                        else if (t.type === 'expense' || t.type === 'employee_advance') monthly[mKey].expenses += a;
                    });
                    const mKeys = Object.keys(monthly).sort();
                    if (mKeys.length === 0) return '';
                    const marginRatio = (window.DB && window.DB.getGrossMarginRatio) ? window.DB.getGrossMarginRatio(reportBranch) : 0.25;
                    let totGP = 0, totNP = 0;
                    return `
                    <h3 style="margin: 14px 0 6px; font-size: 14px; color: #1e293b;">📅 ملخص الحركة والأرباح الشهرية (شهر بشهر — متوسط هامش ربح ${(marginRatio * 100).toFixed(1)}%)</h3>
                    <table style="margin-bottom: 16px;">
                        <thead>
                            <tr>
                                <th>الشهر</th>
                                <th>المبيعات</th>
                                <th>المرتجعات</th>
                                <th>صافي المبيعات</th>
                                <th>المشتريات</th>
                                <th>سداد الموردين</th>
                                <th>المصروفات</th>
                                <th>مجمل ربح المبيعات</th>
                                <th>صافي الربح المقدر</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${mKeys.map(k => {
                                const m = monthly[k];
                                const netS = m.sales - m.returns;
                                const gp = netS * marginRatio;
                                const np = gp - m.expenses;
                                totGP += gp; totNP += np;
                                return `<tr>
                                    <td><strong>${k}</strong></td>
                                    <td class="amount">${window.formatCurrency(m.sales)}</td>
                                    <td class="amount" style="color:#dc2626;">${window.formatCurrency(m.returns)}</td>
                                    <td class="amount" style="color:#059669;font-weight:bold;">${window.formatCurrency(netS)}</td>
                                    <td class="amount">${window.formatCurrency(m.purchases)}</td>
                                    <td class="amount">${window.formatCurrency(m.payments)}</td>
                                    <td class="amount">${window.formatCurrency(m.expenses)}</td>
                                    <td class="amount" style="color:#0284c7;font-weight:bold;">${window.formatCurrency(gp)}</td>
                                    <td class="amount" style="color:${np >= 0 ? '#059669' : '#dc2626'};font-weight:bold;">${window.formatCurrency(np)}</td>
                                </tr>`;
                            }).join('')}
                            <tr style="background:#f1f5f9;font-weight:bold;">
                                <td>الإجمالي</td>
                                <td colspan="6"></td>
                                <td class="amount" style="color:#0284c7;">${window.formatCurrency(totGP)}</td>
                                <td class="amount" style="color:${totNP >= 0 ? '#059669' : '#dc2626'};">${window.formatCurrency(totNP)}</td>
                            </tr>
                        </tbody>
                    </table>`;
                })()}

                <!-- 3. جدول الحركات التفصيلية للفترة -->
                <h3 style="margin-bottom: 6px; font-size: 14px; color: #1e293b;">سجل الحركات التفصيلية للفترة (${filteredTxs.length} حركة)</h3>
                <table>
                    <thead>
                        <tr>
                            <th style="width: 12%;">التاريخ</th>
                            ${reportBranch === 'all' ? '<th style="width: 14%;">المحل / الفرع</th>' : ''}
                            <th style="width: 13%;">النوع</th>
                            <th style="width: 14%;">المبلغ</th>
                            <th style="width: 16%;">طريقة الدفع</th>
                            <th style="width: ${reportBranch === 'all' ? '21%' : '33%'};">البيان / الملاحظات</th>
                            <th style="width: 10%;">بواسطة</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${filteredTxs.length === 0 ? `<tr><td colspan="${reportBranch === 'all' ? 7 : 6}" style="text-align:center;">لا توجد حركات مسجلة في هذه الفترة</td></tr>` : ''}
                        ${filteredTxs.map(t => {
                            let typeTxt = t.type_override || typeLabels[t.type] || t.type;
                            let details = '';
                            if (t.type === 'sales' || t.type === 'sales_return') {
                                let parts = [];
                                if (t.cash) parts.push(`كاش: ${t.cash}`);
                                if (t.visa) parts.push(`فيزا: ${t.visa}`);
                                if (t.instapay) parts.push(`انستا: ${t.instapay}`);
                                if (t.vf73 || t.vf88) parts.push(`فودافون: ${(t.vf73||0)+(t.vf88||0)}`);
                                details = parts.join(' | ');
                            } else {
                                details = paymentMethodNames[t.paymentMethod] || 'كاش';
                            }
                            const branchLabel = t.branch === 'cheri' ? '🍒 بيت الشيري' : '🏪 المحبة';
                            return `
                            <tr>
                                <td>${t.date}</td>
                                ${reportBranch === 'all' ? `<td><span style="font-weight:bold; color:${t.branch === 'cheri' ? '#e11d48' : '#0d9488'};">${branchLabel}</span></td>` : ''}
                                <td>${typeTxt}</td>
                                <td class="amount">${window.formatCurrency(t.amount)}</td>
                                <td><small>${details}</small></td>
                                <td>${t.invoiceNo ? '<strong>فاتورة:</strong> ' + t.invoiceNo + ' - ' : ''}${t.notes || ''}</td>
                                <td>${t.createdBy || '-'}</td>
                            </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;

        const printArea = document.getElementById('treasuryPrintArea');
        if (printArea) {
            printArea.innerHTML = printHtml;
            document.body.classList.add('printing-treasury');
            
            setTimeout(() => {
                window.print();
                setTimeout(() => {
                    document.body.classList.remove('printing-treasury');
                    printArea.innerHTML = '';
                }, 1000);
            }, 300);
        } else {
            alert('خطأ: لم يتم العثور على منطقة الطباعة');
        }
    }

    function editTx(id) {
        let isSupplier = false;
        let tx = window.DB.getTreasuryTxs().find(t => t.id == id);
        if (!tx) {
            tx = window.DB.getSupplierTxs().find(t => t.id == id);
            isSupplier = true;
        }
        if (!tx) return;

        document.getElementById('editTxId').value = tx.id;
        document.getElementById('editTxIsSupplier').value = isSupplier ? 'true' : 'false';
        document.getElementById('editTxDate').value = tx.date;
        document.getElementById('editTxAmount').value = tx.amount;
        document.getElementById('editTxInvoice').value = tx.invoiceNo || '';
        document.getElementById('editTxNotes').value = tx.notes || '';
        document.getElementById('editTxImage').value = '';

        document.getElementById('editTxModalOverlay').classList.add('show');
    }

    function saveEditTx(e) {
        e.preventDefault();
        const id = document.getElementById('editTxId').value;
        const isSupplier = document.getElementById('editTxIsSupplier').value === 'true';
        const date = document.getElementById('editTxDate').value;
        const amount = parseFloat(document.getElementById('editTxAmount').value) || 0;
        const invoiceNo = document.getElementById('editTxInvoice').value;
        const notes = document.getElementById('editTxNotes').value;
        const imageInput = document.getElementById('editTxImage');

        if (amount <= 0) {
            window.showToast('المبلغ غير صالح', 'error');
            return;
        }

        const newData = { date, amount, invoiceNo, notes };

        if (isSupplier) {
            window.DB.updateSupplierTx(id, newData);
        } else {
            // For treasury sales, we need to adjust cash vs other if amount changed.
            // For simplicity, we assign the entire new amount to the original payment method, or just cash if it was split.
            // Let's just update the amount and let the user handle splits properly by deleting and recreating if it's complex sales.
            window.DB.updateTreasuryTx(id, newData);
        }

        if (imageInput && imageInput.files.length > 0) {
            const file = imageInput.files[0];
            const reader = new FileReader();
            reader.onload = function(event) {
                let img = new Image();
                img.onload = function() {
                    const canvas = document.createElement('canvas');
                    let width = img.width; let height = img.height; const MAX = 800;
                    if (width > height && width > MAX) { height *= MAX / width; width = MAX; }
                    else if (height > MAX) { width *= MAX / height; height = MAX; }
                    canvas.width = width; canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, width, height);
                    window.DB.saveImage(id, canvas.toDataURL('image/jpeg', 0.6))
                        .then(() => render())
                        .catch(console.error);
                };
                img.src = event.target.result;
            };
            reader.readAsDataURL(file);
        }

        document.getElementById('editTxModalOverlay').classList.remove('show');
        window.showToast('تم تعديل العملية بنجاح', 'success');
        render();
        
        if (window.Suppliers && document.getElementById('page-suppliers').classList.contains('active')) {
            window.Suppliers.init();
            // Try to keep the supplier details open by simulating click
            if (isSupplier) {
                const tx = window.DB.getSupplierTxs().find(t => t.id == id);
                if (tx) {
                    const supBtn = document.querySelector(`.view-supplier[data-id="${tx.supplierId}"]`);
                    if(supBtn) supBtn.click();
                }
            }
        }
    }

    function deleteTx(id) {
        window.showConfirm('تأكيد الحذف', 'هل أنت متأكد من حذف هذه العملية نهائياً؟', () => {
            // Try delete from both, doesn't matter which one matches
            window.DB.deleteTreasuryTx(id);
            window.DB.deleteSupplierTx(id);
            window.showToast('تم الحذف بنجاح', 'success');
            render();
            // Also re-render suppliers if we are on suppliers page
            if (window.Suppliers && document.getElementById('page-suppliers').classList.contains('active')) {
                window.Suppliers.init();
            }
        });
    }

    // Attach global listener for editTxForm and report form
    document.addEventListener('DOMContentLoaded', () => {
        const editForm = document.getElementById('editTxForm');
        if (editForm) {
            editForm.addEventListener('submit', saveEditTx);
        }
        
        const repBtn = document.getElementById('reportModalClose');
        if (repBtn) repBtn.addEventListener('click', () => {
            const mod = document.getElementById('treasuryReportModal');
            mod.classList.add('hidden');
            mod.classList.remove('show');
        });
        
        const repForm = document.getElementById('treasuryReportForm');
        if (repForm) repForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const from = document.getElementById('repFromDate').value;
            const to = document.getElementById('repToDate').value;
            const includeSuppliersDebt = document.getElementById('repIncludeSuppliersDebt') ? document.getElementById('repIncludeSuppliersDebt').checked : true;
            const includeSalaries = document.getElementById('repIncludeSalaries') ? document.getElementById('repIncludeSalaries').checked : true;
            const repBranch = document.getElementById('repBranch') ? document.getElementById('repBranch').value : 'all';
            const mod = document.getElementById('treasuryReportModal');
            mod.classList.add('hidden');
            mod.classList.remove('show');
            generateAndPrintReport(from, to, includeSuppliersDebt, includeSalaries, repBranch);
        });
    });



    /* ═══════════════════════════════════════════════════════════════════════
       تقفيل الخزنة اليومي ومطابقة النقدية (Daily Cash Closing / Shift Z-Report)
       ═══════════════════════════════════════════════════════════════════════ */
    function calculateDayExpected(branch, date) {
        const trTxs = window.DB.getTreasuryTxs();
        const supTxs = window.DB.getSupplierTxs();

        let cashInSales = 0, cashReturns = 0, cashExpenses = 0, cashSupplierPayments = 0, cashOtherIn = 0, cashOtherOut = 0;
        let expectedVisa = 0, expectedInstapay = 0, expectedVF = 0;
        let totalSales = 0, totalExpenses = 0, totalReturns = 0, totalSupplierPayments = 0;

        const isVF = (m) => ['vf73', 'vf88', 'vodafone_73', 'vodafone_88', 'vodafone', 'vodafone_cash'].includes((m || '').toLowerCase());
        const isInsta = (m) => ['instapay', 'insta'].includes((m || '').toLowerCase());
        const isVisa = (m) => ['visa', 'bank'].includes((m || '').toLowerCase());

        trTxs.forEach(tx => {
            if ((tx.branch || 'almahaba') !== branch) return;
            if (tx.date !== date) return;
            const amt = parseFloat(tx.amount || 0);
            const m = (tx.paymentMethod || 'cash').toLowerCase();

            if (tx.type === 'sales') {
                totalSales += amt;
                const c = parseFloat(tx.cash || 0);
                const v = parseFloat(tx.visa || 0);
                const i = parseFloat(tx.instapay || 0);
                const vf = parseFloat(tx.vf73 || 0) + parseFloat(tx.vf88 || 0);
                if (c || v || i || vf) {
                    cashInSales += c; expectedVisa += v; expectedInstapay += i; expectedVF += vf;
                } else {
                    if (isVisa(m)) expectedVisa += amt;
                    else if (isInsta(m)) expectedInstapay += amt;
                    else if (isVF(m)) expectedVF += amt;
                    else cashInSales += amt;
                }
            } else if (tx.type === 'sales_return') {
                totalReturns += amt;
                const c = parseFloat(tx.cash || 0);
                const v = parseFloat(tx.visa || 0);
                const i = parseFloat(tx.instapay || 0);
                const vf = parseFloat(tx.vf73 || 0) + parseFloat(tx.vf88 || 0);
                if (c || v || i || vf) {
                    cashReturns += c; expectedVisa -= v; expectedInstapay -= i; expectedVF -= vf;
                } else {
                    if (isVisa(m)) expectedVisa -= amt;
                    else if (isInsta(m)) expectedInstapay -= amt;
                    else if (isVF(m)) expectedVF -= amt;
                    else cashReturns += amt;
                }
            } else if (tx.type === 'expense' || tx.type === 'employee_advance') {
                totalExpenses += amt;
                if (isVisa(m)) expectedVisa -= amt;
                else if (isInsta(m)) expectedInstapay -= amt;
                else if (isVF(m)) expectedVF -= amt;
                else cashExpenses += amt;
            } else if (tx.type === 'cash_in') {
                if (isVisa(m)) expectedVisa += amt;
                else if (isInsta(m)) expectedInstapay += amt;
                else if (isVF(m)) expectedVF += amt;
                else cashOtherIn += amt;
            } else if (tx.type === 'cash_out') {
                if (isVisa(m)) expectedVisa -= amt;
                else if (isInsta(m)) expectedInstapay -= amt;
                else if (isVF(m)) expectedVF -= amt;
                else cashOtherOut += amt;
            }
        });

        supTxs.forEach(tx => {
            if (tx.historical) return;
            if ((tx.branch || 'almahaba') !== branch) return;
            if (tx.date !== date) return;
            const amt = parseFloat(tx.amount || 0);
            const m = (tx.paymentMethod || 'cash').toLowerCase();

            if (tx.type === 'payment') {
                totalSupplierPayments += amt;
                if (isVisa(m)) expectedVisa -= amt;
                else if (isInsta(m)) expectedInstapay -= amt;
                else if (isVF(m)) expectedVF -= amt;
                else if (m === 'cash') cashSupplierPayments += amt;
            } else if (tx.type === 'sales_to_supplier') {
                totalSales += amt;
            }
        });

        const expectedCash = cashInSales + cashOtherIn - cashReturns - cashExpenses - cashSupplierPayments - cashOtherOut;
        return {
            cashInSales, cashReturns, cashExpenses, cashSupplierPayments, cashOtherIn, cashOtherOut,
            expectedCash, expectedVisa, expectedInstapay, expectedVF,
            totalSales, totalExpenses, totalReturns, totalSupplierPayments
        };
    }

    function openCloseShiftModal() {
        const isLocked = window.DB.isBranchLocked ? window.DB.isBranchLocked() : false;
        const defaultBranch = isLocked
            ? window.DB.getUserAssignedBranch()
            : (window.DB.getActiveStore() === 'cheri' ? 'cheri' : 'almahaba');
        const today = new Date().toISOString().split('T')[0];

        const html = `
            <form id="closeShiftForm" style="text-align: right; direction: rtl;">
                <div style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
                    <div class="form-group" style="flex:1; min-width:160px;">
                        <label style="font-weight:bold;">المحل / الفرع</label>
                        <select id="csBranch" class="input-field" style="width:100%; font-weight:bold;" ${isLocked ? 'disabled' : ''}>
                            <option value="almahaba" ${defaultBranch === 'almahaba' ? 'selected' : ''}>🏪 محل المحبة</option>
                            <option value="cheri" ${defaultBranch === 'cheri' ? 'selected' : ''}>🍒 محل بيت الشيري</option>
                        </select>
                    </div>
                    <div class="form-group" style="flex:1; min-width:160px;">
                        <label style="font-weight:bold;">تاريخ اليومية</label>
                        <input type="date" id="csDate" class="input-field" value="${today}" required style="width:100%;">
                    </div>
                </div>

                <div id="csSystemSummary" style="background: rgba(99,102,241,0.06); border: 1px solid rgba(99,102,241,0.25); border-radius: 10px; padding: 12px; margin-bottom: 14px;">
                    <!-- يتم التعبئة ديناميكياً -->
                </div>

                <div style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
                    <div class="form-group" style="flex:1; min-width:160px;">
                        <label>رصيد بداية اليوم / عهدة الدرج (اختياري)</label>
                        <input type="number" id="csOpeningCash" class="input-field" value="0" min="0" step="any" style="width:100%;">
                    </div>
                    <div class="form-group" style="flex:1; min-width:160px;">
                        <label style="font-weight:bold; color:#059669;">النقدية (الكاش) المعدودة فعلياً في الدرج *</label>
                        <input type="number" id="csActualCash" class="input-field" required min="0" step="any" placeholder="أدخل المبلغ الذي تم عده..." style="width:100%; font-size:1.1rem; font-weight:bold; border:2px solid #10b981;">
                    </div>
                </div>

                <div id="csVarianceBox" style="padding:12px; border-radius:8px; text-align:center; font-weight:bold; margin-bottom:12px; background:#f8fafc; border:1px dashed #cbd5e1;">
                    أدخل النقدية المعدودة فعلياً لحساب المطابقة (العجز / الزيادة)
                </div>

                <div class="form-group" style="margin-bottom:12px;">
                    <label>ملاحظات التقفيل (اختياري)</label>
                    <textarea id="csNotes" rows="2" class="input-field" placeholder="مثال: تم تسليم الدرج، أو سبب العجز/الزيادة..." style="width:100%;"></textarea>
                </div>

                <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:15px;">
                    <button type="button" class="btn btn-secondary" onclick="window.closeModal()">إلغاء</button>
                    <button type="submit" class="btn btn-success"><i class="fas fa-check-circle"></i> اعتماد التقفيل وطباعة الإيصال</button>
                </div>
            </form>
        `;

        window.showConfirm('تقفيل الخزنة اليومي ومطابقة الدرج', html, () => {});
        const footer = document.querySelector('#modal .modal-footer');
        if (footer) footer.style.display = 'none';

        let currentExpected = null;

        function refreshClosingNumbers() {
            const branch = document.getElementById('csBranch').value;
            const date = document.getElementById('csDate').value;
            const opening = parseFloat(document.getElementById('csOpeningCash').value) || 0;
            currentExpected = calculateDayExpected(branch, date);
            const totalExpectedCash = opening + currentExpected.expectedCash;

            document.getElementById('csSystemSummary').innerHTML = `
                <div style="font-weight:bold; margin-bottom:8px; color:var(--primary); display:flex; justify-content:space-between;">
                    <span>📊 ملخص السيستم ليوم (${date})</span>
                    <span>${branch === 'cheri' ? '🍒 بيت الشيري' : '🏪 المحبة'}</span>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; font-size:0.9rem;">
                    <div>مبيعات كاش (+): <strong style="color:#10b981;">${window.formatCurrency(currentExpected.cashInSales)}</strong></div>
                    <div>إيداعات كاش (+): <strong style="color:#10b981;">${window.formatCurrency(currentExpected.cashOtherIn)}</strong></div>
                    <div>مرتجعات كاش (-): <strong style="color:#f59e0b;">${window.formatCurrency(currentExpected.cashReturns)}</strong></div>
                    <div>مصروفات وسلف كاش (-): <strong style="color:#ef4444;">${window.formatCurrency(currentExpected.cashExpenses)}</strong></div>
                    <div>دفعات موردين كاش (-): <strong style="color:#ef4444;">${window.formatCurrency(currentExpected.cashSupplierPayments)}</strong></div>
                    <div>إجمالي غير نقدي (فيزا/انستا/VF): <strong>${window.formatCurrency(currentExpected.expectedVisa + currentExpected.expectedInstapay + currentExpected.expectedVF)}</strong></div>
                </div>
                <div style="margin-top:10px; padding-top:8px; border-top:1px dashed #cbd5e1; display:flex; justify-content:space-between; align-items:center; font-size:1.05rem;">
                    <span><strong>صافي الكاش المفترض بالدرج (شامل العهدة):</strong></span>
                    <strong style="color:#0f172a; font-size:1.2rem;">${window.formatCurrency(totalExpectedCash)}</strong>
                </div>
            `;

            updateVariance();
        }

        function updateVariance() {
            const actualInput = document.getElementById('csActualCash').value;
            const box = document.getElementById('csVarianceBox');
            if (actualInput === '' || !currentExpected) {
                box.style.background = '#f8fafc';
                box.style.border = '1px dashed #cbd5e1';
                box.style.color = '#64748b';
                box.innerHTML = 'أدخل النقدية المعدودة فعلياً لحساب المطابقة (العجز / الزيادة)';
                return;
            }
            const opening = parseFloat(document.getElementById('csOpeningCash').value) || 0;
            const totalExpectedCash = opening + currentExpected.expectedCash;
            const actualCash = parseFloat(actualInput) || 0;
            const variance = actualCash - totalExpectedCash;

            if (Math.abs(variance) < 0.01) {
                box.style.background = '#ecfdf5';
                box.style.border = '2px solid #10b981';
                box.style.color = '#059669';
                box.innerHTML = '✅ الحساب متطابق 100% (لا يوجد عجز أو زيادة)';
            } else if (variance < 0) {
                box.style.background = '#fef2f2';
                box.style.border = '2px solid #ef4444';
                box.style.color = '#dc2626';
                box.innerHTML = `⚠️ يوجد عجز في الدرج بمقدار: ${window.formatCurrency(Math.abs(variance))}`;
            } else {
                box.style.background = '#eff6ff';
                box.style.border = '2px solid #3b82f6';
                box.style.color = '#2563eb';
                box.innerHTML = `🔵 توجد زيادة في الدرج بمقدار: ${window.formatCurrency(variance)}`;
            }
        }

        document.getElementById('csBranch').addEventListener('change', refreshClosingNumbers);
        document.getElementById('csDate').addEventListener('change', refreshClosingNumbers);
        document.getElementById('csOpeningCash').addEventListener('input', refreshClosingNumbers);
        document.getElementById('csActualCash').addEventListener('input', updateVariance);

        refreshClosingNumbers();

        document.getElementById('closeShiftForm').addEventListener('submit', (e) => {
            e.preventDefault();
            const branch = document.getElementById('csBranch').value;
            const date = document.getElementById('csDate').value;
            const openingCash = parseFloat(document.getElementById('csOpeningCash').value) || 0;
            const actualCash = parseFloat(document.getElementById('csActualCash').value) || 0;
            const notes = document.getElementById('csNotes').value.trim();

            const exp = calculateDayExpected(branch, date);
            const totalExpectedCash = openingCash + exp.expectedCash;
            const variance = actualCash - totalExpectedCash;

            const saved = window.DB.addCashClosing({
                branch,
                date,
                openingCash,
                expectedCash: totalExpectedCash,
                actualCash,
                variance,
                expectedVisa: exp.expectedVisa,
                expectedInstapay: exp.expectedInstapay,
                expectedVF: exp.expectedVF,
                totalSales: exp.totalSales,
                totalExpenses: exp.totalExpenses,
                totalReturns: exp.totalReturns,
                totalSupplierPayments: exp.totalSupplierPayments,
                notes
            });

            window.closeModal();
            if (footer) footer.style.display = 'flex';
            window.showToast('تم حفظ محضر تقفيل الخزنة بنجاح', 'success');
            printClosingReceipt(saved);
        });
    }

    function printClosingReceipt(c) {
        const branchName = c.branch === 'cheri' ? 'محل بيت الشيري لقطع الغيار' : 'محل المحبة لقطع الغيار';
        const isOk = Math.abs(c.variance) < 0.01;
        const statusColor = isOk ? '#059669' : (c.variance < 0 ? '#dc2626' : '#2563eb');
        const statusText = isOk ? 'متطابق 100% ✅' : (c.variance < 0 ? `عجز (${window.formatCurrency(Math.abs(c.variance))}) ⚠️` : `زيادة (${window.formatCurrency(c.variance)}) 🔵`);

        const printHtml = `
            <div style="direction:rtl; text-align:right; font-family:'Cairo', sans-serif; max-width:520px; margin:20px auto; border:2px solid #1e293b; border-radius:10px; padding:20px; background:#fff; color:#111;">
                <div style="text-align:center; border-bottom:2px dashed #cbd5e1; padding-bottom:10px; margin-bottom:15px;">
                    <h2 style="margin:0;">${branchName}</h2>
                    <h3 style="margin:4px 0; color:#475569;">محضر تقفيل الخزنة اليومي</h3>
                    <small>التاريخ: <strong>${c.date}</strong> | المسؤول: <strong>${c.createdBy || '-'}</strong></small>
                </div>
                <div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px dashed #e2e8f0;">
                    <span>إجمالي مبيعات اليوم:</span><strong>${window.formatCurrency(c.totalSales)}</strong>
                </div>
                <div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px dashed #e2e8f0;">
                    <span>إجمالي مصروفات اليوم:</span><strong>${window.formatCurrency(c.totalExpenses)}</strong>
                </div>
                <div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px dashed #e2e8f0;">
                    <span>إجمالي مرتجعات اليوم:</span><strong>${window.formatCurrency(c.totalReturns)}</strong>
                </div>
                <div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px dashed #e2e8f0;">
                    <span>دفعات الموردين اليوم:</span><strong>${window.formatCurrency(c.totalSupplierPayments)}</strong>
                </div>
                <div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px dashed #e2e8f0;">
                    <span>رصيد بداية اليوم (العهدة):</span><strong>${window.formatCurrency(c.openingCash)}</strong>
                </div>
                <div style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #cbd5e1; font-size:1.05rem;">
                    <span>الكاش المفترض بالسيستم:</span><strong>${window.formatCurrency(c.expectedCash)}</strong>
                </div>
                <div style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #cbd5e1; font-size:1.1rem;">
                    <span>الكاش الفعلي المعدود بالدرج:</span><strong style="color:#059669;">${window.formatCurrency(c.actualCash)}</strong>
                </div>
                <div style="margin-top:12px; padding:10px; border-radius:8px; text-align:center; font-weight:bold; font-size:1.1rem; border:2px solid ${statusColor}; color:${statusColor};">
                    حالة المطابقة: ${statusText}
                </div>
                <div style="margin-top:10px; font-size:0.85rem; color:#475569;">
                    أرصدة غير نقدية لليوم: فيزا ${window.formatCurrency(c.expectedVisa)} | انستا ${window.formatCurrency(c.expectedInstapay)} | فودافون ${window.formatCurrency(c.expectedVF)}
                </div>
                ${c.notes ? `<div style="margin-top:10px; padding:8px; background:#f8fafc; border-radius:6px; font-size:0.9rem;">ملاحظات: ${c.notes}</div>` : ''}
            </div>
        `;

        const printArea = document.getElementById('treasuryPrintArea');
        if (printArea) {
            printArea.innerHTML = printHtml;
            document.body.classList.add('printing-treasury');
            setTimeout(() => {
                window.print();
                setTimeout(() => {
                    document.body.classList.remove('printing-treasury');
                    printArea.innerHTML = '';
                }, 1000);
            }, 300);
        }
    }

    function openClosingsHistoryModal() {
        const isAdmin = window.DB.hasPermission('*');
        const isLocked = window.DB.isBranchLocked ? window.DB.isBranchLocked() : false;
        const lockedBranch = window.DB.getUserAssignedBranch ? window.DB.getUserAssignedBranch() : 'all';

        let list = window.DB.getCashClosings().slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.id - a.id));
        if (isLocked) {
            list = list.filter(c => (c.branch || 'almahaba') === lockedBranch);
        }

        const rowsHtml = list.length === 0
            ? '<tr><td colspan="8" class="text-center">لا توجد محاضر تقفيل مسجلة حتى الآن</td></tr>'
            : list.map(c => {
                const isOk = Math.abs(c.variance) < 0.01;
                const badge = isOk
                    ? '<span class="badge badge-success">متطابق ✅</span>'
                    : (c.variance < 0
                        ? `<span class="badge badge-danger">عجز ${window.formatCurrency(Math.abs(c.variance))}</span>`
                        : `<span class="badge badge-primary">زيادة ${window.formatCurrency(c.variance)}</span>`);
                const branchBadge = c.branch === 'cheri'
                    ? '<span class="badge badge-cheri">🍒 بيت الشيري</span>'
                    : '<span class="badge badge-almahaba">🏪 المحبة</span>';

                return `
                    <tr>
                        <td>${c.date}</td>
                        <td>${branchBadge}</td>
                        <td>${c.createdBy || '-'}</td>
                        <td>${window.formatCurrency(c.expectedCash)}</td>
                        <td><strong>${window.formatCurrency(c.actualCash)}</strong></td>
                        <td>${badge}</td>
                        <td><small>${c.notes || '-'}</small></td>
                        <td style="white-space:nowrap;">
                            <button class="btn btn-sm btn-info" onclick="window.Treasury.printClosing('${c.id}')" title="طباعة"><i class="fas fa-print"></i></button>
                            ${isAdmin ? `<button class="btn btn-sm btn-danger" onclick="window.Treasury.deleteClosing('${c.id}')" title="حذف"><i class="fas fa-trash"></i></button>` : ''}
                        </td>
                    </tr>
                `;
            }).join('');

        const html = `
            <div style="direction:rtl; text-align:right; max-height:65vh; overflow-y:auto;">
                <table class="table" style="width:100%;">
                    <thead>
                        <tr>
                            <th>التاريخ</th>
                            <th>الفرع</th>
                            <th>الموظف</th>
                            <th>المفترض</th>
                            <th>الفعلي بالدرج</th>
                            <th>المطابقة</th>
                            <th>ملاحظات</th>
                            <th>إجراء</th>
                        </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
                <div style="display:flex; justify-content:flex-end; margin-top:15px;">
                    <button type="button" class="btn btn-secondary" onclick="window.closeModal()">إغلاق</button>
                </div>
            </div>
        `;

        window.showConfirm('سجل تقفيل الخزنات اليومي', html, () => {});
        const footer = document.querySelector('#modal .modal-footer');
        if (footer) footer.style.display = 'none';
    }

    return {
        init,
        editTx,
        deleteTx,
        calculateBalances,
        printClosing: function(id) { const c = window.DB.getCashClosings().find(x => x.id == id); if (c) printClosingReceipt(c); },
        deleteClosing: function(id) { if (!window.DB.hasPermission('*')) return; window.DB.deleteCashClosing(id); window.showToast('Done', 'success'); openClosingsHistoryModal(); },
        viewAttachment: function(id) {
            window.DB.getImage(id).then(imgData => {
                if (imgData) {
                    document.getElementById('attachedImagePreview').src = imgData;
                    document.getElementById('imageModalOverlay').classList.add('show');
                }
            });
        }
    };
})();






