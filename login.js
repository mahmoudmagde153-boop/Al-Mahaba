/**
 * ============================================================
 *  نظام تسجيل الدخول والصلاحيات - Login & Auth Module
 *  شركة المحبة لقطع الغيار & بيت الشيري
 * ============================================================
 */

window.Login = (function () {
    'use strict';

    function init() {
        // التحقق مما إذا كان هناك جلسة مسجلة مسبقاً من قاعدة البيانات
        const sessionUser = window.DB.getCurrentUser();
        if (sessionUser) {
            applyPermissions();
            hideLogin();
            redirectIfUnauthorized();
        } else {
            showLogin();
        }

        const loginForm = document.getElementById('loginForm');
        if (loginForm) {
            loginForm.addEventListener('submit', handleLogin);
        }

        const logoutBtn = document.getElementById('logoutBtn');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', handleLogout);
        }
    }

    function redirectIfUnauthorized() {
        const currentHash = window.location.hash.replace('#', '') || 'dashboard';
        if (!window.DB.hasPermission('*') && !window.DB.hasPermission(currentHash)) {
            if (window.DB.hasPermission('treasury')) {
                window.navigateTo('treasury');
            } else {
                window.navigateTo('attendance');
            }
        }
    }

    async function handleLogin(e) {
        e.preventDefault();
        const user = document.getElementById('loginUsername').value.trim();
        const pass = document.getElementById('loginPassword').value.trim();

        if (window.DB.login(user, pass)) {
            successLogin();
            return;
        }

        // إذا كانت المزامنة السحابية ما زالت جارية، ننتظرها بحد أقصى 5 ثوانٍ ثم نعيد المحاولة
        if (window.DB.cloudSyncPromise && !window.DB.cloudSyncDone) {
            if (window.showToast) window.showToast('جاري التحقق من بيانات الحساب من السحابة...', 'info');
            try {
                await Promise.race([
                    window.DB.cloudSyncPromise,
                    new Promise(resolve => setTimeout(resolve, 5000))
                ]);
            } catch (_) {}
            if (window.DB.login(user, pass)) {
                successLogin();
                return;
            }
        }

        window.showToast('اسم المستخدم أو كلمة المرور غير صحيحة', 'error');
    }

    function successLogin() {
        applyPermissions();
        hideLogin();
        window.showToast(`أهلاً بك يا ${window.DB.getCurrentUser().name}`, 'success');

        // توجيه حسب الصلاحية لأول صفحة متاحة
        if (window.DB.hasPermission('*') || window.DB.hasPermission('dashboard')) {
            window.navigateTo('dashboard');
        } else if (window.DB.hasPermission('treasury')) {
            window.navigateTo('treasury');
        } else {
            window.navigateTo('attendance');
        }
    }

    function handleLogout() {
        window.DB.logout();
        showLogin();
        document.getElementById('loginUsername').value = '';
        document.getElementById('loginPassword').value = '';
        // Reload page to reset state safely
        location.reload();
    }

    function applyPermissions() {
        const user = window.DB.getCurrentUser();
        if (!user) return;

        const logoutBtn = document.getElementById('logoutBtn');
        if (logoutBtn) {
            logoutBtn.style.display = 'block';
            logoutBtn.innerHTML = `تسجيل خروج (${user.name})`;
        }

        // قفل مبدل الفروع العلوي إذا كان المستخدم مقيداً بفرع محدد
        const storeSelect = document.getElementById('globalStoreSelect');
        if (storeSelect && window.DB.isBranchLocked) {
            if (window.DB.isBranchLocked()) {
                const branch = window.DB.getUserAssignedBranch();
                window.DB.setActiveStore(branch);
                storeSelect.value = branch;
                storeSelect.disabled = true;
                storeSelect.title = 'حسابك مخصص لهذا الفرع فقط';
                storeSelect.style.opacity = '0.85';
                storeSelect.style.cursor = 'not-allowed';
            } else {
                storeSelect.disabled = false;
                storeSelect.title = 'التبديل بين المحلات';
                storeSelect.style.opacity = '1';
                storeSelect.style.cursor = 'pointer';
            }
        }

        // Apply visual permission rules (hiding tabs)
        document.querySelectorAll('.nav-item').forEach(el => {
            const page = el.getAttribute('data-page');
            if (!page) return;
            
            if (window.DB.hasPermission('*') || window.DB.hasPermission(page)) {
                el.style.display = 'flex';
            } else {
                if (['dashboard', 'treasury', 'suppliers', 'salaries', 'employees', 'payslip', 'archive', 'settings', 'users'].includes(page)) {
                    el.style.display = 'none';
                }
            }
        });
    }

    function showLogin() {
        const overlay = document.getElementById('loginOverlay');
        if (overlay) overlay.classList.remove('hidden');
    }

    function hideLogin() {
        const overlay = document.getElementById('loginOverlay');
        if (overlay) overlay.classList.add('hidden');
    }

    function getUser() {
        return window.DB.getCurrentUser();
    }

    return {
        init,
        getUser,
        handleLogout,
        applyPermissions
    };
})();
