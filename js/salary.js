/**
 * ============================================================
 *  حساب المرتبات وبونص منتصف الشهر - Salary & Mid-Month Bonus Module
 *  شركة المحبة لقطع الغيار
 * ============================================================
 *  - جدول شامل: حساب تلقائي من بيانات الحضور
 *  - حقول يدوية: السلف، البونص، أيام السهرة، خصم الإجازات
 *  - نظام بونص منتصف الشهر (1-15) مربوط بمبيعات الشهر السابق ونسب الأداء
 * ============================================================
 */

window.Salary = (function () {
  'use strict';

  /* ───── حالة الصفحة ───── */
  let selectedMonth = '';
  let currentTotalNetSalary = 0;
  let currentTotalAdvances = 0;
  let currentTotalPayout = 0;

  /* ───── إعدادات بونص منتصف الشهر الافتراضية ───── */
  const DEFAULT_BONUS_BENCHMARKS = {
    'محمود': 2500,
    'محمد': 2500,
    'حاتم': 2000,
    'خوليو': 1500,
    'فهد': 1500,
    'حمص': 1200
  };

  let midBonusState = {
    currentMonth: '',
    salesMonth: '',
    actualSales: 0,
    salesRatio: 0,
    employeeRows: []
  };

  /* ───── مساعدات التواريخ والمبيعات ───── */
  function getPreviousMonth(monthStr) {
    if (!monthStr || !monthStr.includes('-')) return window.getCurrentMonth();
    const [y, m] = monthStr.split('-').map(Number);
    if (m === 1) {
      return `${y - 1}-12`;
    }
    const prev = m - 1;
    return `${y}-${prev < 10 ? '0' + prev : prev}`;
  }

  function getMonthNetSales(monthStr) {
    const txs = window.DB.get('treasury_txs') || [];
    let sales = 0;
    let returns = 0;
    txs.forEach(tx => {
      if (tx.date && tx.date.startsWith(monthStr)) {
        if (tx.type === 'sales' || tx.type === 'sales_to_supplier') {
          sales += parseFloat(tx.amount || 0);
        } else if (tx.type === 'sales_return') {
          returns += parseFloat(tx.amount || 0);
        }
      }
    });
    return Math.max(0, sales - returns);
  }

  function getEmployeeBaseBonus(empName) {
    if (!empName) return 1000;
    for (const [key, val] of Object.entries(DEFAULT_BONUS_BENCHMARKS)) {
      if (empName.includes(key)) return val;
    }
    return 1000;
  }

  /* ───── نقطة الدخول ───── */
  function init() {
    selectedMonth = window.getCurrentMonth();
    render();
  }

  /* ───── بناء صفحة المرتبات ───── */
  function render() {
    const container = document.getElementById('page-salaries');
    if (!container) return;

    container.innerHTML = `
      <div class="salary-page">
        <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 15px;">
          <h2><i class="fas fa-calculator"></i> كشف المرتبات</h2>
          <div class="header-actions" style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
            <div class="month-selector" style="display: flex; align-items: center; gap: 8px;">
              <label for="sal-month" style="font-weight: bold;">الشهر:</label>
              <input type="month" id="sal-month" class="input-field" value="${selectedMonth}" style="padding: 6px 10px;" />
            </div>
            <button class="btn btn-primary" id="save-salary-btn">
              <i class="fas fa-save"></i> حفظ البيانات اليدوية
            </button>
            <button class="btn btn-warning" id="pay-salary-btn">
              <i class="fas fa-money-check-alt"></i> تم صرف رواتب الشهر
            </button>
            <button class="btn btn-info" id="mid-month-bonus-btn" style="background: linear-gradient(135deg, #0d9488, #059669); color: #fff;">
              <i class="fas fa-award"></i> 🎯 بونص منتصف الشهر (1-15)
            </button>
          </div>
        </div>

        <div class="salary-table-wrapper glass-card">
          <div class="salary-scroll" style="overflow-x: auto;">
            <table class="table salary-table" id="salary-table">
              <thead></thead>
              <tbody></tbody>
              <tfoot></tfoot>
            </table>
          </div>
        </div>
      </div>
    `;

    attachEvents();
    populateTable();
  }

  /* ───── ربط أحداث الصفحة ───── */
  function attachEvents() {
    const monthInput = document.getElementById('sal-month');
    if (monthInput) {
      monthInput.addEventListener('change', function () {
        selectedMonth = this.value;
        populateTable();
      });
    }

    const saveBtn = document.getElementById('save-salary-btn');
    if (saveBtn) {
      saveBtn.addEventListener('click', saveManualFields);
    }

    const payBtn = document.getElementById('pay-salary-btn');
    if (payBtn) {
      payBtn.addEventListener('click', () => paySalaries());
    }

    const midBonusBtn = document.getElementById('mid-month-bonus-btn');
    if (midBonusBtn) {
      midBonusBtn.addEventListener('click', () => openMidMonthBonusModal());
    }
  }

  /* ───── حساب وعرض جدول المرتبات ───── */
  function populateTable() {
    const table = document.getElementById('salary-table');
    if (!table) return;

    const employees = window.DB.getEmployees().filter(e => e.active !== false);
    const attendance = window.DB.getAttendance(selectedMonth) || {};
    const salaryDetails = window.DB.getSalaryDetails(selectedMonth) || {};
    const settings = window.DB.getSettings();

    const [year, month] = selectedMonth.split('-').map(Number);
    const daysInMonth = window.getDaysInMonth(year, month);
    const weeklyOff = getWeeklyOffIndex(settings);
    const workHours = settings.workHours || settings.workHoursPerDay || 10;
    const overtimeRate = settings.overtimeRate || 100;

    // رأس الجدول
    table.querySelector('thead').innerHTML = `
      <tr>
        <th class="sticky-col">الاسم</th>
        <th>أيام الحضور</th>
        <th>أيام الغياب</th>
        <th>الإجازات</th>
        <th>الراتب الأساسي</th>
        <th class="deduction-col">خصم الغياب</th>
        <th>ساعات التأخير</th>
        <th class="deduction-col">خصم التأخير</th>
        <th class="deduction-col editable-header">السلف</th>
        <th class="deduction-col">بونص منصرف مسبقاً</th>
        <th class="addition-col editable-header">إجمالي البونص</th>
        <th class="editable-header">أيام السهرة</th>
        <th class="addition-col">بدل السهرة</th>
        <th class="deduction-col editable-header">خصم الإجازات</th>
        <th class="net-col">الصافي المنصرف</th>
      </tr>
    `;

    // حساب كل موظف
    let rows = '';
    const totals = {
      presentDays: 0, absentDays: 0, leaveDays: 0,
      baseSalary: 0, absenceDeduction: 0, lateHours: 0, lateDeduction: 0,
      advances: 0, paidBonus: 0, bonus: 0, overtimeDays: 0, overtimeAllowance: 0,
      leaveDeduction: 0, netSalary: 0
    };

    employees.forEach(emp => {
      const empAtt = attendance[emp.id] || {};
      const empSalary = salaryDetails[emp.id] || {};

      let presentDays = 0, absentDays = 0, leaveDays = 0, lateHours = 0;

      for (let d = 1; d <= daysInMonth; d++) {
        const date = new Date(year, month - 1, d);
        const dow = date.getDay();
        if (dow === weeklyOff) continue;

        const status = empAtt[d] || empAtt[String(d)];
        if (!status) continue;

        switch (status) {
          case 'present':
          case 'errand':
            presentDays++;
            break;
          case 'half_day':
            presentDays += 0.5;
            absentDays += 0.5;
            break;
          case 'absent':
          case 'absent_excused':
            absentDays++;
            break;
          case 'leave':
            leaveDays++;
            break;
          case 'official_holiday':
            presentDays++;
            break;
          default:
            if (status.startsWith('late_')) {
              presentDays++;
              lateHours += parseInt(status.split('_')[1]) || 0;
            }
        }
      }

      // الحسابات المالية
      const dailyRate = emp.baseSalary / 30;
      const hourlyRate = dailyRate / workHours;
      const absenceDeduction = round2(dailyRate * absentDays);
      const lateDeduction = round2(hourlyRate * lateHours);

      // الحقول اليدوية
      const advances = Number(empSalary.advances) || 0;
      const paidBonus = Number(empSalary.paidBonus) || 0;
      const bonus = Number(empSalary.bonus) || 0;
      const overtimeDays = Number(empSalary.overtimeDays) || 0;
      const overtimeAllowance = round2(overtimeDays * overtimeRate);
      const leaveDeduction = Number(empSalary.leaveDeduction) || 0;

      const netSalary = round2(
        emp.baseSalary - absenceDeduction - lateDeduction - advances - leaveDeduction + bonus + overtimeAllowance
      );

      // تجميع الإجماليات
      totals.presentDays += presentDays;
      totals.absentDays += absentDays;
      totals.leaveDays += leaveDays;
      totals.baseSalary += emp.baseSalary;
      totals.absenceDeduction += absenceDeduction;
      totals.lateHours += lateHours;
      totals.lateDeduction += lateDeduction;
      totals.advances += advances;
      totals.paidBonus += paidBonus;
      totals.bonus += bonus;
      totals.overtimeDays += overtimeDays;
      totals.overtimeAllowance += overtimeAllowance;
      totals.leaveDeduction += leaveDeduction;
      totals.netSalary += netSalary;

      rows += `
        <tr data-emp-id="${emp.id}">
          <td class="sticky-col emp-name">
            <div>${emp.name}</div>
            <select class="sal-emp-branch" data-id="${emp.id}" onchange="window.Salary.setEmployeeBranch('${emp.id}', this.value)" style="margin-top:3px;font-size:0.75rem;padding:2px 4px;border-radius:6px;border:1px solid var(--border-color);background:var(--bg-secondary);color:var(--text-primary);cursor:pointer;">
              <option value="almahaba" ${(emp.branch||'almahaba')==='almahaba'?'selected':''}>🏪 المحبة</option>
              <option value="cheri" ${(emp.branch||'almahaba')==='cheri'?'selected':''}>🍒 بيت الشيري</option>
            </select>
          </td>
          <td>${presentDays}</td>
          <td class="${absentDays > 0 ? 'text-danger' : ''}">${absentDays}</td>
          <td>${leaveDays}</td>
          <td>${window.formatCurrency(emp.baseSalary)}</td>
          <td class="deduction-val">${absenceDeduction > 0 ? '-' + window.formatCurrency(absenceDeduction) : '—'}</td>
          <td class="${lateHours > 0 ? 'text-warning' : ''}">${lateHours}</td>
          <td class="deduction-val">${lateDeduction > 0 ? '-' + window.formatCurrency(lateDeduction) : '—'}</td>
          <td class="deduction-val">
            <input type="number" class="salary-input manual-field" data-field="advances" 
                   value="${advances}" min="0" step="100" />
          </td>
          <td class="deduction-val">${paidBonus > 0 ? '-' + window.formatCurrency(paidBonus) : '—'}</td>
          <td class="addition-val">
            <input type="number" class="salary-input manual-field" data-field="bonus" 
                   value="${bonus}" min="0" step="50" />
          </td>
          <td>
            <input type="number" class="salary-input manual-field" data-field="overtimeDays" 
                   value="${overtimeDays}" min="0" step="1" />
          </td>
          <td class="addition-val">${overtimeAllowance > 0 ? '+' + window.formatCurrency(overtimeAllowance) : '—'}</td>
          <td class="deduction-val">
            <input type="number" class="salary-input manual-field" data-field="leaveDeduction" 
                   value="${leaveDeduction}" min="0" step="100" />
          </td>
          <td class="net-salary ${netSalary >= emp.baseSalary ? 'text-success' : 'text-danger'}">
            <strong>${window.formatCurrency(netSalary)}</strong>
          </td>
        </tr>
      `;
    });

    table.querySelector('tbody').innerHTML = rows;

    currentTotalNetSalary = round2(totals.netSalary);
    currentTotalAdvances = round2(totals.advances);
    currentTotalPayout = round2(totals.netSalary + totals.advances);

    // صف الإجماليات
    table.querySelector('tfoot').innerHTML = `
      <tr class="totals-row">
        <td class="sticky-col"><strong>الإجمالي</strong></td>
        <td><strong>${totals.presentDays}</strong></td>
        <td class="text-danger"><strong>${totals.absentDays}</strong></td>
        <td><strong>${totals.leaveDays}</strong></td>
        <td><strong>${window.formatCurrency(totals.baseSalary)}</strong></td>
        <td class="deduction-val"><strong>${totals.absenceDeduction > 0 ? '-' + window.formatCurrency(totals.absenceDeduction) : '—'}</strong></td>
        <td><strong>${totals.lateHours}</strong></td>
        <td class="deduction-val"><strong>-${window.formatCurrency(totals.lateDeduction)}</strong></td>
        <td class="deduction-val"><strong>-${window.formatCurrency(totals.advances)}</strong></td>
        <td class="deduction-val"><strong>-${window.formatCurrency(totals.paidBonus)}</strong></td>
        <td class="addition-val"><strong>+${window.formatCurrency(totals.bonus)}</strong></td>
        <td><strong>${totals.overtimeDays}</strong></td>
        <td class="addition-val"><strong>${totals.overtimeAllowance > 0 ? '+' + window.formatCurrency(totals.overtimeAllowance) : '—'}</strong></td>
        <td class="deduction-val"><strong>${window.formatCurrency(totals.leaveDeduction)}</strong></td>
        <td class="net-salary"><strong>${window.formatCurrency(round2(totals.netSalary))}</strong></td>
      </tr>
    `;
  }

  /* ───── حفظ الحقول اليدوية ───── */
  function saveManualFields() {
    const table = document.getElementById('salary-table') || document.getElementById('salaryTable');
    if (!table) return;

    const targetMonth = selectedMonth || (document.getElementById('salaryMonthSelect')?.value) || window.getCurrentMonth();
    const salaryDetails = window.DB.getSalaryDetails(targetMonth) || {};
    const rows = table.querySelectorAll('tbody tr[data-emp-id], tbody tr');
    let updatedAny = false;

    rows.forEach(row => {
      const empId = row.dataset.empId || row.querySelector('.salary-input')?.dataset.emp;
      if (!empId) return;

      const currentEmpDetails = salaryDetails[empId] || { advances: 0, bonus: 0, overtimeDays: 0, leaveDeduction: 0, paidBonus: 0 };
      let empChanged = false;
      const newDetails = { ...currentEmpDetails };

      const inputs = row.querySelectorAll('.manual-field, .salary-input');
      inputs.forEach(input => {
        const field = input.dataset.field;
        if (!field) return;
        const newVal = Number(input.value) || 0;
        if (Number(currentEmpDetails[field] || 0) !== newVal) {
          newDetails[field] = newVal;
          empChanged = true;
        }
      });

      if (empChanged) {
        window.DB.updateSalaryDetailsForEmployee(targetMonth, empId, newDetails);
        updatedAny = true;
      }
    });

    if (updatedAny) {
      window.showToast('تم حفظ بيانات المرتبات بنجاح', 'success');
    } else {
      window.showToast('لم يتم تعديل أي بيانات للحفظ', 'info');
    }

    if (document.getElementById('salary-table')) {
      populateTable();
    } else if (window.renderSalaries) {
      window.renderSalaries();
    }
  }

  /* ───── صرف المرتبات ───── */
  function paySalaries(month) {
    const targetMonth = month || selectedMonth || (document.getElementById('salaryMonthSelect')?.value) || (document.getElementById('sal-month')?.value) || window.getCurrentMonth();
    const activeBr = (window.DB.getActiveStore) ? window.DB.getActiveStore() : 'all';
    const monthStats = window.DB.calculateMonthSalaries(targetMonth, activeBr);
    const netSalaryToPay = monthStats && monthStats.hasData ? monthStats.totalNet : currentTotalNetSalary;
    const advancesPaid = monthStats && monthStats.hasData ? monthStats.totalAdvances : currentTotalAdvances;

    if (netSalaryToPay <= 0) {
      window.showToast('لا توجد رواتب مستحقة للصرف لهذا الشهر', 'error');
      return;
    }

    const msg = `هل أنت متأكد من تأكيد صرف الرواتب لشهر (${targetMonth})؟
المبلغ الفعلي الذي سيخرج ويُخصم الآن من الخزنة (كاش):
- صافي المرتبات المنصرفة: ${window.formatCurrency(netSalaryToPay)}

⚠️ تنبيه هام لمنع تكرار خصم السلف والبونص:
إجمالي السلف والبونص المنصرف مسبقاً (${window.formatCurrency(advancesPaid)}) تم خصمه بالفعل من استحقاق الموظفين، ولن يتم تكرار خصمه من الخزنة الآن لأنه خَرج وسُجل بالفعل خلال الشهر.`;

    window.showConfirm('تأكيد صرف صافي الرواتب', msg, function () {
      if (window.DB.addTreasuryTx) {
        const todayStr = new Date().toISOString().split('T')[0];
        if (activeBr === 'all') {
          const almCal = window.DB.calculateMonthSalaries(targetMonth, 'almahaba');
          const chCal = window.DB.calculateMonthSalaries(targetMonth, 'cheri');
          if (almCal.totalNet > 0) {
            window.DB.addTreasuryTx({ id: Date.now(), branch: 'almahaba', date: todayStr, type: 'expense', amount: almCal.totalNet, notes: 'صرف صافي رواتب موظفي المحبة لشهر: ' + targetMonth, paymentMethod: 'cash' });
          }
          if (chCal.totalNet > 0) {
            window.DB.addTreasuryTx({ id: Date.now() + 1, branch: 'cheri', date: todayStr, type: 'expense', amount: chCal.totalNet, notes: 'صرف صافي رواتب موظفي بيت الشيري لشهر: ' + targetMonth, paymentMethod: 'cash' });
          }
        } else {
          window.DB.addTreasuryTx({
            id: Date.now(),
            branch: activeBr,
            date: todayStr,
            type: 'expense',
            amount: netSalaryToPay,
            notes: 'صرف صافي رواتب الموظفين لشهر: ' + targetMonth + ' (' + (activeBr === 'cheri' ? 'بيت الشيري' : 'المحبة') + ')',
            paymentMethod: 'cash'
          });
        }
        window.showToast('تم صرف صافي الرواتب وخصمها من الخزنة بنجاح دون تكرار السلف', 'success');
        if (window.renderSalaries) window.renderSalaries();
        if (document.getElementById('salary-table')) populateTable();
      }
    });
  }

  /* ════════════════════════════════════════════════════════════════════
     نظام بونص منتصف الشهر (1-15) - Mid-Month Bonus System
     ════════════════════════════════════════════════════════════════════ */

  function openMidMonthBonusModal(month) {
    const curMonth = month || selectedMonth || (document.getElementById('salaryMonthSelect')?.value) || (document.getElementById('attendanceMonthSelect')?.value) || window.getCurrentMonth();
    const prevMonth = getPreviousMonth(curMonth);
    const initialSales = getMonthNetSales(prevMonth);

    midBonusState.currentMonth = curMonth;
    midBonusState.salesMonth = prevMonth;
    midBonusState.actualSales = initialSales;

    renderMidMonthBonusModal();
    const overlay = document.getElementById('midMonthBonusModalOverlay');
    if (overlay) overlay.classList.add('show');
  }

  function closeMidMonthBonusModal() {
    const overlay = document.getElementById('midMonthBonusModalOverlay');
    if (overlay) overlay.classList.remove('show');
  }

  function renderMidMonthBonusModal() {
    const body = document.getElementById('midMonthBonusModalBody');
    if (!body) return;

    const actualSales = Number(midBonusState.actualSales) || 0;
    // شرط المستخدم الصريح: لو المبيعات أقل من 500 ألف مفيش بونص
    const isSalesEligible = actualSales >= 500000;
    const salesRatio = isSalesEligible ? (actualSales / 1000000) : 0;
    midBonusState.salesRatio = salesRatio;

    const employees = window.DB.getEmployees().filter(e => e.active !== false);
    const attendance = window.DB.getAttendance(midBonusState.currentMonth) || {};

    let tableRows = '';
    let totalCalculated = 0;
    let totalApproved = 0;
    midBonusState.employeeRows = [];

    employees.forEach((emp, index) => {
      const empAtt = attendance[emp.id] || {};
      const baseBonus = getEmployeeBaseBonus(emp.name);

      let unexcusedAbsent = 0; // -10% per day
      let excusedAbsent = 0;   // -5% per day
      let halfDays = 0;        // -3% per day
      let lateHours = 0;       // -1% per hour
      let presentDays = 0;

      // تقييم الأداء من اليوم 1 إلى اليوم 15 من شهر الصرف
      for (let d = 1; d <= 15; d++) {
        const status = empAtt[d] || empAtt[String(d)];
        if (!status) continue;

        if (status === 'absent') {
          unexcusedAbsent++;
        } else if (status === 'absent_excused') {
          excusedAbsent++;
        } else if (status === 'half_day') {
          halfDays++;
          presentDays += 0.5;
        } else if (typeof status === 'string' && status.startsWith('late_')) {
          presentDays++;
          lateHours += parseInt(status.split('_')[1]) || 0;
        } else if (status === 'present' || status === 'errand' || status === 'official_holiday' || status === 'leave') {
          presentDays++;
        }
      }

      // خصومات النسبة المئوية
      const deductionPercent = (unexcusedAbsent * 10) + (excusedAbsent * 5) + (halfDays * 3) + (lateHours * 1);
      const eligibilityPercent = Math.max(0, 100 - deductionPercent);

      // احتساب البونص
      let calculatedBonus = 0;
      if (isSalesEligible && eligibilityPercent > 0) {
        calculatedBonus = Math.round(baseBonus * salesRatio * (eligibilityPercent / 100));
      }

      totalCalculated += calculatedBonus;
      totalApproved += calculatedBonus;

      midBonusState.employeeRows.push({
        empId: emp.id,
        name: emp.name,
        baseBonus,
        unexcusedAbsent,
        excusedAbsent,
        halfDays,
        lateHours,
        deductionPercent,
        eligibilityPercent,
        calculatedBonus,
        finalAmount: calculatedBonus
      });

      // وسم النسبة
      let badgeColor = '#10b981'; // أخضر
      if (eligibilityPercent < 70) badgeColor = '#ef4444'; // أحمر
      else if (eligibilityPercent < 90) badgeColor = '#f59e0b'; // برتقالي

      tableRows += `
        <tr data-emp-id="${emp.id}" style="border-bottom: 1px solid var(--border-color, #e2e8f0);">
          <td style="padding: 10px; font-weight: bold;">${index + 1}. ${emp.name} <small style="font-size:0.7rem;opacity:0.8;">(${(emp.branch||"almahaba")==="cheri"?"🍒 شيري":"🏪 محبة"})</small></td>
          <td style="padding: 10px; text-align: center;">
            <input type="number" class="input-field mid-base-bonus-input" data-emp-id="${emp.id}" 
                   value="${baseBonus}" min="0" step="100" 
                   style="width: 90px; text-align: center; padding: 4px;" title="المستهدف الأساسي على المليون" />
          </td>
          <td style="padding: 10px; font-size: 0.85rem; line-height: 1.5;">
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              ${unexcusedAbsent > 0 ? `<span style="background: rgba(239, 68, 68, 0.15); color: #dc2626; padding: 2px 6px; border-radius: 4px; font-weight: bold;">غياب بدون إذن: ${unexcusedAbsent} (-${unexcusedAbsent * 10}%)</span>` : ''}
              ${excusedAbsent > 0 ? `<span style="background: rgba(245, 158, 11, 0.15); color: #d97706; padding: 2px 6px; border-radius: 4px; font-weight: bold;">غياب بإذن: ${excusedAbsent} (-${excusedAbsent * 5}%)</span>` : ''}
              ${halfDays > 0 ? `<span style="background: rgba(59, 130, 246, 0.15); color: #2563eb; padding: 2px 6px; border-radius: 4px;">نصف يوم: ${halfDays} (-${halfDays * 3}%)</span>` : ''}
              ${lateHours > 0 ? `<span style="background: rgba(107, 114, 128, 0.15); color: #4b5563; padding: 2px 6px; border-radius: 4px;">تأخير: ${lateHours} س (-${lateHours * 1}%)</span>` : ''}
              ${(unexcusedAbsent === 0 && excusedAbsent === 0 && halfDays === 0 && lateHours === 0) ? `<span style="color: #059669; font-weight: bold;">✅ التزام وانضباط تام</span>` : ''}
            </div>
          </td>
          <td style="padding: 10px; text-align: center;">
            <span style="display: inline-block; padding: 4px 10px; border-radius: 12px; background: ${badgeColor}; color: #fff; font-weight: bold; font-size: 0.85rem;">
              ${eligibilityPercent}%
            </span>
          </td>
          <td style="padding: 10px; text-align: center; font-weight: bold; color: #475569;">
            ${window.formatCurrency(calculatedBonus)}
          </td>
          <td style="padding: 10px; text-align: center;">
            <input type="number" class="input-field mid-final-bonus-input" data-emp-id="${emp.id}" 
                   value="${calculatedBonus}" min="0" step="50" 
                   style="width: 110px; font-weight: bold; text-align: center; color: #0d9488; border: 2px solid #0d9488; border-radius: 6px; padding: 6px;" />
          </td>
        </tr>
      `;
    });

    body.innerHTML = `
      <!-- شريط إعدادات الشهر والمبيعات -->
      <div style="background: var(--bg-hover, #f8fafc); border: 1px solid var(--border-color, #e2e8f0); border-radius: 10px; padding: 15px; margin-bottom: 15px;">
        <div style="display: flex; gap: 20px; align-items: center; flex-wrap: wrap; justify-content: space-between;">
          <div style="display: flex; gap: 15px; align-items: center; flex-wrap: wrap;">
            <div>
              <label style="font-weight: bold; display: block; margin-bottom: 4px; font-size: 0.85rem;">شهر صرف البونص (التقييم 1 - 15):</label>
              <input type="month" id="midBonusCurrentMonthInput" class="input-field" value="${midBonusState.currentMonth}" style="padding: 6px 10px;" />
            </div>
            <div>
              <label style="font-weight: bold; display: block; margin-bottom: 4px; font-size: 0.85rem;">شهر المبيعات المعتمد:</label>
              <span style="font-weight: bold; color: #0d9488; background: #fff; border: 1px solid #cbd5e1; padding: 6px 12px; border-radius: 6px; display: inline-block;">
                📅 ${midBonusState.salesMonth}
              </span>
            </div>
            <div>
              <label style="font-weight: bold; display: block; margin-bottom: 4px; font-size: 0.85rem;">إجمالي مبيعات الشهر السابق (ج.م):</label>
              <div style="display: flex; gap: 6px; align-items: center;">
                <input type="number" id="midBonusActualSalesInput" class="input-field" value="${actualSales}" min="0" step="10000" style="width: 140px; font-weight: bold; padding: 6px 10px;" />
                <button type="button" id="midBonusRecalcBtn" class="btn btn-secondary" style="padding: 6px 10px;" title="إعادة الحساب">
                  <i class="fas fa-sync-alt"></i>
                </button>
              </div>
            </div>
          </div>
          
          <div style="text-align: left; min-width: 180px;">
            <div style="font-size: 0.85rem; color: #64748b;">نسبة المبيعات للمليون:</div>
            <div style="font-size: 1.4rem; font-weight: bold; color: ${isSalesEligible ? '#059669' : '#dc2626'};">
              ${isSalesEligible ? (salesRatio * 100).toFixed(1) + '%' : '0% (تحت 500 ألف)'}
            </div>
          </div>
        </div>

        ${!isSalesEligible ? `
          <div style="margin-top: 10px; background: rgba(239, 68, 68, 0.1); border: 1px solid #ef4444; color: #b91c1c; padding: 8px 12px; border-radius: 6px; font-weight: bold; font-size: 0.85rem;">
            ⚠️ تنبيه: مبيعات الشهر السابق (${window.formatCurrency(actualSales)}) أقل من الحد الأدنى المقرر للبونص (500,000 ج.م). البونص المحسوب تلقائياً = 0 ج.م (ويمكنك التعديل اليدوي إن رغبت).
          </div>
        ` : ''}
      </div>

      <!-- إرشادات احتساب الأداء -->
      <div style="background: rgba(13, 148, 136, 0.08); border-right: 4px solid #0d9488; padding: 10px 14px; border-radius: 6px; margin-bottom: 15px; font-size: 0.82rem; color: #334155;">
        <strong>📌 قواعد ونسب الخصم على أداء أول 15 يوماً من شهر الصرف:</strong>
        غياب بدون إذن: <strong>-10%</strong> لكل يوم | 
        غياب بإذن: <strong>-5%</strong> لكل يوم | 
        نصف يوم: <strong>-3%</strong> لكل يوم | 
        تأخير: <strong>-1%</strong> لكل ساعة تأخير.
        <br>
        (البونص المحسوب = البونص الأساسي × نسبة المبيعات × نسبة استحقاق الأداء). خانة <strong>"البونص المعتمد للصرف"</strong> متاحة للتعديل اليدوي الكامل لأي موظف.
      </div>

      <!-- جدول الموظفين -->
      <div style="max-height: 400px; overflow-y: auto; border: 1px solid var(--border-color, #e2e8f0); border-radius: 8px; margin-bottom: 20px;">
        <table style="width: 100%; border-collapse: collapse; text-align: right; font-size: 0.9rem;">
          <thead style="background: var(--bg-hover, #f1f5f9); position: sticky; top: 0; z-index: 2;">
            <tr style="border-bottom: 2px solid var(--border-color, #cbd5e1);">
              <th style="padding: 10px;">الموظف</th>
              <th style="padding: 10px; text-align: center;">مستهدف المليون</th>
              <th style="padding: 10px;">أداء الحضور (1 إلى 15)</th>
              <th style="padding: 10px; text-align: center;">نسبة الاستحقاق</th>
              <th style="padding: 10px; text-align: center;">المحسوب</th>
              <th style="padding: 10px; text-align: center; color: #0d9488;">المعتمد للصرف (ج.م)</th>
            </tr>
          </thead>
          <tbody>
            ${tableRows}
          </tbody>
        </table>
      </div>

      <!-- ملخص الإجمالي والأزرار -->
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 15px; padding-top: 15px; border-top: 2px solid var(--border-color, #e2e8f0);">
        <div style="font-size: 1.1rem;">
          <span>إجمالي البونص المعتمد للصرف الآن:</span>
          <strong id="midBonusTotalDisplay" style="color: #0d9488; font-size: 1.3rem; margin-right: 8px;">
            ${window.formatCurrency(totalApproved)}
          </strong>
        </div>

        <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
          <button type="button" class="btn btn-secondary" onclick="window.Salary.closeMidMonthBonusModal()">إلغاء</button>
          <button type="button" id="midBonusPrintBtn" class="btn btn-primary" style="background: #3b82f6;">
            <i class="fas fa-print"></i> طباعة كشف التوقيع
          </button>
          <button type="button" id="midBonusConfirmPayBtn" class="btn btn-success" style="background: #059669; font-weight: bold; padding: 8px 18px;">
            <i class="fas fa-check-circle"></i> اعتماد وصرف من الخزنة
          </button>
        </div>
      </div>
    `;

    bindMidMonthBonusEvents();
  }

  function bindMidMonthBonusEvents() {
    // تغيير شهر الصرف
    const monthInput = document.getElementById('midBonusCurrentMonthInput');
    if (monthInput) {
      monthInput.addEventListener('change', function () {
        midBonusState.currentMonth = this.value;
        midBonusState.salesMonth = getPreviousMonth(this.value);
        midBonusState.actualSales = getMonthNetSales(midBonusState.salesMonth);
        renderMidMonthBonusModal();
      });
    }

    // تعديل المبيعات أو الضغط على زر إعادة الحساب
    const salesInput = document.getElementById('midBonusActualSalesInput');
    const recalcBtn = document.getElementById('midBonusRecalcBtn');
    if (salesInput) {
      salesInput.addEventListener('change', function () {
        midBonusState.actualSales = parseFloat(this.value) || 0;
        renderMidMonthBonusModal();
      });
    }
    if (recalcBtn) {
      recalcBtn.addEventListener('click', function () {
        if (salesInput) midBonusState.actualSales = parseFloat(salesInput.value) || 0;
        renderMidMonthBonusModal();
      });
    }

    // تعديل المستهدف الأساسي لموظف
    document.querySelectorAll('.mid-base-bonus-input').forEach(input => {
      input.addEventListener('change', function () {
        const empId = parseInt(this.dataset.empId);
        const newBase = parseFloat(this.value) || 0;
        const empRow = midBonusState.employeeRows.find(r => r.empId === empId);
        if (empRow) {
          empRow.baseBonus = newBase;
          const isSalesEligible = (Number(midBonusState.actualSales) || 0) >= 500000;
          let calculated = 0;
          if (isSalesEligible && empRow.eligibilityPercent > 0) {
            calculated = Math.round(newBase * midBonusState.salesRatio * (empRow.eligibilityPercent / 100));
          }
          empRow.calculatedBonus = calculated;
          empRow.finalAmount = calculated;
          
          // تحديث الحقل المقابل
          const finalInput = document.querySelector(`.mid-final-bonus-input[data-emp-id="${empId}"]`);
          if (finalInput) finalInput.value = calculated;
          updateMidBonusTotalDisplay();
        }
      });
    });

    // تعديل البونص المعتمد للصرف يدوياً
    document.querySelectorAll('.mid-final-bonus-input').forEach(input => {
      input.addEventListener('input', function () {
        const empId = parseInt(this.dataset.empId);
        const val = parseFloat(this.value) || 0;
        const empRow = midBonusState.employeeRows.find(r => r.empId === empId);
        if (empRow) empRow.finalAmount = val;
        updateMidBonusTotalDisplay();
      });
    });

    // زر طباعة كشف التوقيع
    const printBtn = document.getElementById('midBonusPrintBtn');
    if (printBtn) {
      printBtn.addEventListener('click', printMidMonthBonusReport);
    }

    // زر الاعتماد والصرف
    const confirmBtn = document.getElementById('midBonusConfirmPayBtn');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', confirmPayMidMonthBonus);
    }
  }

  function updateMidBonusTotalDisplay() {
    let total = 0;
    document.querySelectorAll('.mid-final-bonus-input').forEach(input => {
      total += parseFloat(input.value) || 0;
    });
    const display = document.getElementById('midBonusTotalDisplay');
    if (display) display.textContent = window.formatCurrency(total);
  }

  function confirmPayMidMonthBonus() {
    let totalAmount = 0;
    const finalPayments = [];

    document.querySelectorAll('.mid-final-bonus-input').forEach(input => {
      const empId = parseInt(input.dataset.empId);
      const amount = parseFloat(input.value) || 0;
      if (empId && amount > 0) {
        totalAmount += amount;
        finalPayments.push({ empId, amount });
      }
    });

    if (totalAmount <= 0) {
      window.showToast('لا توجد مبالغ بونص محددة للصرف', 'error');
      return;
    }

    const curMonth = midBonusState.currentMonth;
    const salesMonth = midBonusState.salesMonth;

    const msg = `هل أنت متأكد من اعتماد وصرف بونص منتصف شهر (${curMonth}) للموظفين؟

- إجمالي المبلغ المنصرف كاش الآن: ${window.formatCurrency(totalAmount)}
- عدد الموظفين المستحقين: ${finalPayments.length} موظف
- عن مبيعات شهر: ${salesMonth}

⚙️ المعاملة المحاسبية الأوتوماتيكية:
1- سيتم تسجيل حركة منصرف نقدي (مصاريف بونص) في الخزنة لخصم السيولة الآن.
2- سيتم تسجيل المبلغ في سجل رواتب شهر (${curMonth}) كـ (بونص) و (بونص منصرف مسبقاً) لضمان ظهوره في مفردات المرتب بدون تكرار صرفه نهاية الشهر.`;

    window.showConfirm('تأكيد صرف بونص منتصف الشهر', msg, function () {
      const today = new Date().toISOString().split('T')[0];
      const salaryDetails = window.DB.getSalaryDetails(curMonth) || {};

      // 1- تحديث سجلات المرتبات لكل موظف
      finalPayments.forEach(p => {
        const emp = window.DB.getEmployeeById(p.empId);
        const currentEmpDetails = salaryDetails[p.empId] || { advances: 0, bonus: 0, overtimeDays: 0, leaveDeduction: 0, paidBonus: 0 };
        
        currentEmpDetails.bonus = (Number(currentEmpDetails.bonus) || 0) + p.amount;
        currentEmpDetails.paidBonus = (Number(currentEmpDetails.paidBonus) || 0) + p.amount;

        window.DB.updateSalaryDetailsForEmployee(curMonth, p.empId, currentEmpDetails);
      });

      // 2- تسجيل حركة منصرف نقدية بالخزنة
      if (window.DB.addTreasuryTx) {
        window.DB.addTreasuryTx({
          id: Date.now(),
          date: today,
          type: 'expense',
          amount: totalAmount,
          notes: `صرف بونص منتصف شهر (${curMonth}) للموظفين عن مبيعات شهر (${salesMonth}) - إجمالي: ${window.formatCurrency(totalAmount)}`,
          paymentMethod: 'cash'
        });
      }

      window.showToast('تم اعتماد وصرف بونص منتصف الشهر وخصمه من الخزنة بنجاح', 'success');

      // تحديث الجداول المعروضة
      if (document.getElementById('salary-table')) populateTable();
      if (window.renderSalaries) window.renderSalaries();
      if (window.Attendance && window.Attendance.init) window.Attendance.init();

      // سؤال المستخدم عن طباعة الكشف
      setTimeout(() => {
        window.showConfirm('طباعة كشف التوقيع', 'تم الصرف بنجاح! هل تود فتح كشف توقيع واستلام البونص للطباعة الآن؟', function () {
          printMidMonthBonusReport();
          closeMidMonthBonusModal();
        });
      }, 500);
    });
  }

  function printMidMonthBonusReport() {
    const curMonth = midBonusState.currentMonth || window.getCurrentMonth();
    const salesMonth = midBonusState.salesMonth || getPreviousMonth(curMonth);
    const actualSales = Number(midBonusState.actualSales) || 0;
    const isSalesEligible = actualSales >= 500000;
    const salesRatio = isSalesEligible ? (actualSales / 1000000) : 0;

    let rowsHTML = '';
    let totalPaid = 0;

    midBonusState.employeeRows.forEach((row, idx) => {
      const inputEl = document.querySelector(`.mid-final-bonus-input[data-emp-id="${row.empId}"]`);
      const finalAmt = inputEl ? parseFloat(inputEl.value) || 0 : row.finalAmount;
      totalPaid += finalAmt;

      rowsHTML += `
        <tr>
          <td style="text-align: center;">${idx + 1}</td>
          <td style="font-weight: bold;">${row.name}</td>
          <td style="text-align: center;">${window.formatCurrency(row.baseBonus)}</td>
          <td style="font-size: 0.8rem; text-align: right;">
            غياب بدون: ${row.unexcusedAbsent} | غياب بإذن: ${row.excusedAbsent} | نص يوم: ${row.halfDays} | تأخير: ${row.lateHours}س
          </td>
          <td style="text-align: center; font-weight: bold;">${row.eligibilityPercent}%</td>
          <td style="text-align: center; font-weight: bold; font-size: 1.1rem; color: #000;">
            ${window.formatCurrency(finalAmt)}
          </td>
          <td style="min-width: 130px; height: 35px; border-bottom: 1px dotted #888;"></td>
        </tr>
      `;
    });

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      window.showToast('تعذر فتح نافذة الطباعة، يرجى السماح بالنوافذ المنبثقة', 'error');
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="ar" dir="rtl">
      <head>
        <meta charset="UTF-8">
        <title>كشف استلام بونص منتصف الشهر - ${curMonth}</title>
        <style>
          body {
            font-family: 'Segoe UI', Tahoma, Arial, sans-serif;
            direction: rtl;
            margin: 20px;
            color: #1e293b;
          }
          .header {
            text-align: center;
            border-bottom: 2px solid #0f172a;
            padding-bottom: 12px;
            margin-bottom: 15px;
          }
          .header h1 { margin: 0 0 5px 0; font-size: 1.6rem; }
          .header h2 { margin: 0 0 10px 0; font-size: 1.2rem; color: #0d9488; }
          .meta-info {
            display: flex;
            justify-content: space-between;
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            padding: 10px 15px;
            border-radius: 6px;
            margin-bottom: 15px;
            font-size: 0.9rem;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 20px;
          }
          th, td {
            border: 1px solid #94a3b8;
            padding: 8px 10px;
          }
          th {
            background-color: #e2e8f0;
            color: #0f172a;
          }
          .total-row {
            background-color: #f1f5f9;
            font-weight: bold;
            font-size: 1.1rem;
          }
          .signatures {
            display: flex;
            justify-content: space-between;
            margin-top: 40px;
            padding: 0 30px;
          }
          .sig-box {
            text-align: center;
            min-width: 180px;
          }
          .sig-line {
            margin-top: 50px;
            border-top: 1px solid #000;
          }
          @media print {
            body { margin: 10mm; }
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>شركة المحبة لقطع الغيار</h1>
          <h2>كشف استلام وتوقيع بونص منتصف الشهر (أداء 1 - 15)</h2>
        </div>

        <div class="meta-info">
          <div><strong>شهر الصرف:</strong> ${curMonth}</div>
          <div><strong>عن مبيعات شهر:</strong> ${salesMonth}</div>
          <div><strong>المبيعات المحققة:</strong> ${window.formatCurrency(actualSales)}</div>
          <div><strong>نسبة المبيعات للمليون:</strong> ${(salesRatio * 100).toFixed(1)}%</div>
          <div><strong>تاريخ الطباعة:</strong> ${new Date().toLocaleDateString('ar-EG')}</div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 40px;">م</th>
              <th>اسم الموظف</th>
              <th style="width: 110px;">المستهدف (ع المليون)</th>
              <th>أداء الحضور (1 إلى 15)</th>
              <th style="width: 90px;">نسبة الاستحقاق</th>
              <th style="width: 130px;">البونص المنصرف</th>
              <th style="width: 150px;">توقيع الموظف بالاستلام</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHTML}
          </tbody>
          <tfoot>
            <tr class="total-row">
              <td colspan="5" style="text-align: left; padding-left: 20px;">الإجمالي الكلي المنصرف:</td>
              <td style="text-align: center; color: #0d9488;">${window.formatCurrency(totalPaid)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>

        <div class="signatures">
          <div class="sig-box">
            <strong>المحاسب المسئول</strong>
            <div class="sig-line">التوقيع</div>
          </div>
          <div class="sig-box">
            <strong>مدير الحسابات</strong>
            <div class="sig-line">التوقيع</div>
          </div>
          <div class="sig-box">
            <strong>اعتماد الإدارة</strong>
            <div class="sig-line">التوقيع والختم</div>
          </div>
        </div>

        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  }

  /* ───── مساعدات ───── */
  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function getWeeklyOffIndex(settings) {
    const dayMap = {
      'الأحد': 0, 'الإثنين': 1, 'الثلاثاء': 2, 'الأربعاء': 3,
      'الخميس': 4, 'الجمعة': 5, 'السبت': 6
    };
    return dayMap[settings.weeklyOff] ?? 0;
  }

  /* ───── الواجهة العامة ───── */
  return {
    init,
    render,
    populateTable,
    saveManualFields,
    paySalaries,
    openMidMonthBonusModal,
    closeMidMonthBonusModal,
    confirmPayMidMonthBonus,
    printMidMonthBonusReport,
    setEmployeeBranch(empId, newBr) {
      const empObj = window.DB.getEmployees().find(x => String(x.id) === String(empId));
      if (empObj) {
        empObj.branch = newBr;
        window.DB.saveEmployee(empObj);
        if (window.showToast) window.showToast(`✅ تم نقل "${empObj.name}" إلى ${newBr === 'cheri' ? '🍒 بيت الشيري' : '🏪 محل المحبة'}`, 'success');
        populateTable();
      }
    }
  };
})();
