/* ╔══════════════════════════════════════════════════════════════════════════════╗
   ║  شركة المحبة لقطع الغيار - قاعدة البيانات المحلية                         ║
   ║  Database Manager - LocalStorage Persistence Layer                          ║
   ╚══════════════════════════════════════════════════════════════════════════════╝ */

/**
 * مدير قاعدة البيانات المحلية
 * يستخدم LocalStorage لحفظ البيانات بشكل دائم في المتصفح
 */
class DB {
    constructor() {
        /** @type {string} بادئة مميزة لتجنب تداخل البيانات */
        this.PREFIX = 'almahaba_';
        
        /** @type {string} إصدار قاعدة البيانات */
        this.VERSION = '1.0.0';

        // تهيئة السحابة وذاكرة التخزين السريع (In-Memory Cache)
        this._cache = Object.create(null);
        this._dataVersion = 0;
        this._partnerBalancesCache = null;
        this._partnerBalancesVersion = -1;
        this._investmentSummaryCache = Object.create(null);
        this._investmentSummaryVersion = -1;
        this._sdkLoadPromise = null;
        this.connectSupabase();
    }

    connectSupabase() {
        if (!this.supabase && typeof window !== 'undefined' && window.supabase) {
            this.supabase = window.supabase.createClient(
                'https://qcppvkjfsxuctgbylcpm.supabase.co',
                'sb_publishable_i43B3x7fbi_nT0xSfpBEmA_7_sjBA-A' // استخدم الـ Anon Key هنا
            );
        }
        return this.supabase;
    }

    loadSupabaseSdkAsync() {
        if (this.connectSupabase()) return Promise.resolve(this.supabase);
        if (typeof document === 'undefined') return Promise.resolve(null);
        if (this._sdkLoadPromise) return this._sdkLoadPromise;

        this._sdkLoadPromise = new Promise((resolve) => {
            const s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
            s.async = true;
            s.onload = () => resolve(this.connectSupabase());
            s.onerror = () => resolve(null);
            (document.head || document.body || document.documentElement).appendChild(s);
        });
        return this._sdkLoadPromise;
    }

    _fixLocalStorage() {
        if (localStorage.getItem('almahaba_data_fixed_v6')) return;
        
        const tables = ['settings', 'employees', 'treasury_txs', 'suppliers', 'supplier_txs', 'attendance', 'salary_details', 'archive'];
        let changed = false;
        tables.forEach(table => {
            let data = this.get(table);
            if (data) {
                const map = {
                    'overtimerate': 'overtimeRate', 'workhoursperday': 'workHoursPerDay', 'weeklyoff': 'weeklyOff',
                    'basesalary': 'baseSalary', 'leavebalance': 'leaveBalance', 'joindate': 'joinDate',
                    'initialbalance': 'initialBalance', 'initialtreasury': 'initialTreasury', 'initialvisa': 'initialVisa',
                    'supplierid': 'supplierId', 'invoiceno': 'invoiceNo', 'createdby': 'createdBy',
                    'totalsalaries': 'totalSalaries', 'employeecount': 'employeeCount', 'attendancerate': 'attendanceRate',
                    'handledby': 'handledBy', 'overtimedays': 'overtimeDays'
                };
                
                const fixObj = (obj) => {
                    if (!obj || typeof obj !== 'object') return;
                    if (Array.isArray(obj)) {
                        obj.forEach(o => fixObj(o));
                        return;
                    }
                    for (let k in obj) {
                        if (map[k] && obj[map[k]] === undefined) {
                            obj[map[k]] = obj[k];
                            delete obj[k];
                            changed = true;
                        } else if (typeof obj[k] === 'object') {
                            fixObj(obj[k]);
                        }
                    }
                };
                fixObj(data);
                this._setLocal(table, data);
            }
        });

        // Fix tiny Supplier IDs
        let suppliers = this.get('suppliers') || [];
        let txs = this.get('supplier_txs') || [];
        let linkChanged = false;
        
        txs.forEach(tx => {
            if (tx.supplierId) {
                // If the supplierId is tiny, it means it was divided by 1000
                const supplierExists = suppliers.find(s => s.id == tx.supplierId);
                if (!supplierExists) {
                    const originalSupplier = suppliers.find(s => Math.floor(s.id / 1000) == tx.supplierId);
                    if (originalSupplier) {
                        tx.supplierId = originalSupplier.id;
                        linkChanged = true;
                        changed = true;
                    }
                }
            }
        });

        if (linkChanged) {
            this.set('supplier_txs', txs);
        }

        let treasuryTxs = this.get('treasury_txs') || [];
        let treasuryChanged = false;
        treasuryTxs.forEach(tx => {
            if (tx.supplierId) {
                const supplierExists = suppliers.find(s => s.id == tx.supplierId);
                if (!supplierExists) {
                    const originalSupplier = suppliers.find(s => Math.floor(s.id / 1000) == tx.supplierId);
                    if (originalSupplier) {
                        tx.supplierId = originalSupplier.id;
                        treasuryChanged = true;
                        changed = true;
                    }
                }
            }
        });

        if (treasuryChanged) {
            this.set('treasury_txs', treasuryTxs);
        }

        if (changed || linkChanged || treasuryChanged) {
            this._setLocal('last_updated', Date.now() + 5000);
            console.log('✅ Ultimate Fix Applied to Corrupted Data.');
            localStorage.setItem('almahaba_data_fixed_v6', 'true');
            if (window.location) window.location.reload();
        } else {
            localStorage.setItem('almahaba_data_fixed_v6', 'true');
        }
    }

    async _fetchFromSupabase() {
        if (!this.supabase) return false;
        try {
            const skipUntil = parseInt(this.get('skip_cloud_fetch_until') || 0, 10);
            if (skipUntil > Date.now()) {
                console.log('⏭️ تم تخطي السحب السحابي مؤقتاً للحفاظ على البيانات المستوردة حديثاً');
                return false;
            }
            // فحص سريع قبل تحميل جميع الصفوف لتفادي البطء في الزيارات المتكررة
            const hasLocalInit = !!this.get('initialized');
            const hasLocalSeeds =
                localStorage.getItem('almahaba_mahaba_pdf_imported_v8') === '1' &&
                localStorage.getItem('almahaba_cheri_pdf_imported_v12') === '1';
            const lastCount = this.get('last_kv_count');
            const lastSync = parseInt(this.get('last_kv_sync') || 0, 10);

            if (hasLocalInit && hasLocalSeeds && lastCount > 0 && lastSync > 0) {
                try {
                    const [countRes, latestRes] = await Promise.all([
                        this.supabase.from('attendance').select('month_key', { count: 'exact', head: true }),
                        this.supabase.from('attendance').select('created_at').order('created_at', { ascending: false }).limit(1)
                    ]);
                    if (!countRes.error && !latestRes.error) {
                        const remoteCount = countRes.count || 0;
                        const latestRow = latestRes.data && latestRes.data[0];
                        const remoteLatestTs = latestRow && latestRow.created_at ? new Date(latestRow.created_at).getTime() : 0;
                        if (remoteCount > 0 && remoteCount === lastCount && remoteLatestTs <= lastSync) {
                            console.log('⚡ السحابة متطابقة مع البيانات المحلية — لا حاجة لإعادة التحميل');
                            return false;
                        }
                    }
                } catch (_) {}
            }

            console.log('☁️ Fetching data from Supabase KV...');
            // Fetch all rows
            let allRows = [];
            let page = 0;
            const pageSize = 1000;
            while (true) {
                const { data, error } = await this.supabase.from('attendance').select('*').range(page * pageSize, (page + 1) * pageSize - 1);
                if (error) throw error;
                if (!data || data.length === 0) break;
                allRows = allRows.concat(data);
                if (data.length < pageSize) break;
                page++;
            }

            if (allRows.length === 0) return false;

            // Check if we need to migrate from FULL_DB_BACKUP
            const legacyRow = allRows.find(r => r.month_key === 'FULL_DB_BACKUP');
            if (legacyRow) {
                console.log('🔄 Found Legacy FULL_DB_BACKUP. Migrating to KV...');
                await this._migrateLegacyToKV(legacyRow.data);
                return false; // Migration will reload the page
            }

            // Reconstruct tables from KV rows
            const reconstructed = {
                users: [],
                employees: [],
                treasury_txs: [],
                cash_closings: [],
                suppliers: [],
                supplier_txs: [],
                inventory: [],
                cheri_partner_txs: [],
                attendance: {},
                salary_details: {},
                archive: [],
                settings: this.get('settings') || {}
            };

            let maxCreatedAt = 0;
            for (const row of allRows) {
                const key = row.month_key;
                const data = row.data;
                if (row.created_at) {
                    const ts = new Date(row.created_at).getTime();
                    if (ts > maxCreatedAt) maxCreatedAt = ts;
                }

                if (key.startsWith('users_')) reconstructed.users.push(data);
                else if (key.startsWith('employees_')) reconstructed.employees.push(data);
                else if (key.startsWith('treasury_txs_')) reconstructed.treasury_txs.push(data);
                else if (key.startsWith('cash_closings_')) reconstructed.cash_closings.push(data);
                else if (key.startsWith('suppliers_')) reconstructed.suppliers.push(data);
                else if (key.startsWith('supplier_txs_')) reconstructed.supplier_txs.push(data);
                else if (key.startsWith('inventory_')) reconstructed.inventory.push(data);
                else if (key.startsWith('cheri_partner_txs_')) reconstructed.cheri_partner_txs.push(data);
                else if (key.startsWith('archive_')) reconstructed.archive.push(data);
                else if (key.startsWith('settings_')) reconstructed.settings = data;
                else if (key.startsWith('attendance_')) {
                    const withoutPrefix = key.replace('attendance_', '');
                    const parts = withoutPrefix.split('_');
                    const month = parts[0];
                    const empId = parts[1];
                    if (!reconstructed.attendance[month]) reconstructed.attendance[month] = {};
                    if (empId) {
                        reconstructed.attendance[month][empId] = data;
                    } else {
                        reconstructed.attendance[month] = { ...reconstructed.attendance[month], ...data };
                    }
                }
                else if (key.startsWith('salary_details_')) {
                    const withoutPrefix = key.replace('salary_details_', '');
                    const parts = withoutPrefix.split('_');
                    const month = parts[0];
                    const empId = parts[1];
                    if (!reconstructed.salary_details[month]) reconstructed.salary_details[month] = {};
                    if (empId) {
                        reconstructed.salary_details[month][empId] = data;
                    } else {
                        reconstructed.salary_details[month] = { ...reconstructed.salary_details[month], ...data };
                    }
                }
            }

            // Update local storage unconditionally if we successfully fetched from cloud
            // This ensures all users see the latest updates from other users regardless of clock drift
            console.log('🔄 Updating local storage from cloud...');
            for (let k in reconstructed) {
                if (k === 'users' && (!reconstructed.users || reconstructed.users.length === 0)) continue;
                if (k === 'cheri_partner_txs' && (!reconstructed.cheri_partner_txs || reconstructed.cheri_partner_txs.length === 0) && (this.get('cheri_partner_txs') || []).length > 0) continue;
                this._setLocal(k, reconstructed[k]);
            }
            this._setLocal('initialized', true);
            this._setLocal('last_kv_count', allRows.length);
            this._setLocal('last_kv_sync', Math.max(maxCreatedAt, Date.now()));

            if (typeof window !== 'undefined' && window.AlMahabaSeeds && typeof window.AlMahabaSeeds.ensureLoaded === 'function') {
                await window.AlMahabaSeeds.ensureLoaded({ afterSync: true });
            } else {
                if (typeof window !== 'undefined' && window.applyMahabaSeedV3) {
                    window.applyMahabaSeedV3({ afterSync: true });
                }
                if (typeof window !== 'undefined' && window.applyCheriSeedV6) {
                    window.applyCheriSeedV6({ afterSync: true });
                } else if (typeof window !== 'undefined' && window.reconcileCheriSuppliers) {
                    window.reconcileCheriSuppliers();
                }
            }
            this.consolidateNonCashToCash(true);
            return true;

        } catch(e) {
            console.error('Fetch error', e);
            return false;
        }
    }

    async _migrateLegacyToKV(legacyData) {
        try {
            console.log('🚀 Starting Migration to KV format...');
            // Upsert all users
            if (legacyData.users) {
                for (const u of legacyData.users) await this._upsertRow('users', u.id, u);
            }
            if (legacyData.employees) {
                for (const e of legacyData.employees) await this._upsertRow('employees', e.id, e);
            }
            if (legacyData.suppliers) {
                for (const s of legacyData.suppliers) await this._upsertRow('suppliers', s.id, s);
            }
            if (legacyData.supplier_txs) {
                for (const tx of legacyData.supplier_txs) await this._upsertRow('supplier_txs', tx.id, tx);
            }
            if (legacyData.treasury_txs) {
                for (const tx of legacyData.treasury_txs) await this._upsertRow('treasury_txs', tx.id, tx);
            }
            if (legacyData.archive) {
                for (const a of legacyData.archive) await this._upsertRow('archive', a.month, a);
            }
            if (legacyData.settings) {
                await this._upsertRow('settings', 'global', legacyData.settings);
            }
            if (legacyData.attendance) {
                for (const month in legacyData.attendance) await this._upsertRow('attendance', month, legacyData.attendance[month]);
            }
            if (legacyData.salary_details) {
                for (const month in legacyData.salary_details) await this._upsertRow('salary_details', month, legacyData.salary_details[month]);
            }

            // Finally, delete FULL_DB_BACKUP
            await this.supabase.from('attendance').delete().eq('month_key', 'FULL_DB_BACKUP');
            console.log('✅ Migration completed successfully');
            
            this._setLocal('last_kv_sync', Date.now());
            sessionStorage.setItem('almahaba_just_fetched', '1');
            window.location.reload();
        } catch (e) {
            console.error('Migration failed:', e);
        }
    }

    async _upsertRow(table, id, data) {
        if (!this.supabase) return;
        try {
            const key = `${table}_${id}`;
            const { data: result, error } = await this.supabase
                .from('attendance')
                .upsert({ month_key: key, data: data })
                .select('created_at')
                .single();
            if (result && result.created_at) {
                this._setLocal('last_kv_sync', new Date(result.created_at).getTime());
            } else {
                this._setLocal('last_kv_sync', Date.now()); // fallback
            }
        } catch(e) { console.error(`Failed to upsert ${table}_${id}`, e); }
    }

    async _upsertRowsBatch(table, items, idFn = (x) => x.id, dataFn = null) {
        if (!items || items.length === 0) return;
        if (!this.supabase) await this.loadSupabaseSdkAsync();
        if (!this.supabase) return;
        try {
            const dedup = new Map();
            for (let i = 0; i < items.length; i++) {
                const it = items[i];
                if (!it) continue;
                const rowId = idFn(it);
                if (rowId === undefined || rowId === null || rowId === '') continue;
                const payload = dataFn ? dataFn(it) : it;
                dedup.set(`${table}_${rowId}`, { month_key: `${table}_${rowId}`, data: payload });
            }
            const rows = Array.from(dedup.values());
            const chunkSize = 150;
            for (let i = 0; i < rows.length; i += chunkSize) {
                const chunk = rows.slice(i, i + chunkSize);
                const { error } = await this.supabase.from('attendance').upsert(chunk);
                if (error) console.error(`Batch upsert error on ${table}:`, error);
            }
            this._setLocal('last_kv_sync', Date.now());
            this._setLocal('last_kv_count', 0);
        } catch (e) {
            console.error(`Failed batch upsert for ${table}:`, e);
        }
    }

    async _deleteRow(table, id) {
        if (!this.supabase) return;
        try {
            const key = `${table}_${id}`;
            await this.supabase.from('attendance').delete().eq('month_key', key);
            // We just trigger a generic update for last_kv_sync to trigger fetches
            // or we just leave it so the next fetch catches deletions.
            // But deleting doesn't return created_at. We will just use Date.now() 
            // since we deleted it, it won't have a created_at anyway.
            this._setLocal('last_kv_sync', Date.now());
        } catch(e) { console.error(`Failed to delete ${table}_${id}`, e); }
    }

    async _syncToSupabase() { /* Obsolete */ }
    async _syncAllToSupabase() { /* Obsolete */ }

    /* ═══════════════════════════════════════════════════════════════════════
       التهيئة الأولية
       ═══════════════════════════════════════════════════════════════════════ */

    /**
     * تهيئة قاعدة البيانات بالبيانات الافتراضية إذا كانت فارغة
     */
    init() {
        this._fixLocalStorage();
        // التحقق من وجود بيانات مسبقة
        if (!this.get('initialized')) {
            console.log('🔧 تهيئة قاعدة البيانات لأول مرة...');
            this._initDefaultEmployees();
            this._initDefaultSettings();
            this._initDefaultAttendance();
            this._initDefaultSalaryDetails();
            this._setLocal('suppliers', []);
            this._setLocal('supplier_txs', []);
            this._setLocal('treasury_txs', []);
            this._setLocal('users', [{
                id: 1,
                username: 'admin',
                password: '123', // Default simple password
                name: 'المدير الرئيسي',
                role: 'admin',
                permissions: ['*']
            }]);
            this._setLocal('initialized', true);
            this._setLocal('version', this.VERSION);
            console.log('✅ تم تهيئة قاعدة البيانات بنجاح');
        } else {
            console.log('📂 قاعدة البيانات موجودة بالفعل');
            // تأكد من وجود جدول المستخدمين في التحديث
            if (!this.get('users')) {
                this.set('users', [{
                    id: 1,
                    username: 'admin',
                    password: '123',
                    name: 'المدير الرئيسي',
                    role: 'admin',
                    permissions: ['*']
                }]);
            }
        }

        // تحديث الحضور لشهر يونيو 2026 من ملف الإكسيل الجديد (بدون سلف أو بونص)
        if (!this.get('attendance_updated_june2026_v5')) {
            console.log('🔄 تحديث حضور شهر يونيو 2026 من الشيت...');
            const attendance = this.get('attendance') || {};
            attendance['2026-06'] = {
                1: { 1:'present', 2:'present', 3:'present', 4:'present', 5:'present', 6:'present', 7:'leave', 8:'present', 9:'present', 10:'present', 11:'present', 12:'present', 13:'present', 14:'leave', 15:'present', 16:'present', 17:'present', 18:'present', 19:'present', 20:'present', 21:'leave', 22:'present', 23:'present', 24:'present', 25:'present', 26:'present', 27:'present', 28:'leave', 29:'present' },
                2: { 1:'late_3', 2:'half_day', 3:'half_day', 4:'half_day', 5:'present', 6:'half_day', 7:'leave', 8:'half_day', 9:'present', 10:'present', 11:'present', 12:'present', 13:'present', 14:'leave', 15:'present', 16:'present', 17:'present', 18:'present', 19:'late_2', 20:'late_1', 21:'leave', 22:'absent', 23:'late_2', 24:'late_2', 25:'half_day', 26:'present', 27:'half_day', 28:'leave', 29:'half_day' },
                3: { 1:'absent', 2:'late_2', 3:'late_2', 4:'half_day', 5:'present', 6:'half_day', 7:'leave', 8:'half_day', 9:'half_day', 10:'late_1', 11:'half_day', 12:'absent', 13:'absent', 14:'present', 15:'half_day', 16:'present', 17:'present', 18:'present', 19:'late_2', 20:'late_1', 21:'leave', 22:'present', 23:'late_2', 24:'present', 25:'half_day', 26:'present', 27:'half_day', 28:'leave', 29:'present' },
                4: { 1:'absent', 2:'absent', 3:'absent', 4:'absent', 5:'absent', 6:'absent', 7:'leave', 8:'absent', 9:'absent', 10:'absent', 11:'absent', 12:'absent', 13:'absent', 14:'leave', 15:'absent', 16:'absent', 17:'absent', 18:'absent', 19:'absent', 20:'absent', 21:'absent', 22:'absent', 23:'absent', 24:'absent', 25:'absent', 26:'half_day', 27:'half_day', 28:'leave', 29:'present' },
                5: { 1:'absent', 2:'absent', 3:'absent', 4:'absent', 5:'absent', 6:'absent', 7:'leave', 8:'absent', 9:'absent', 10:'absent', 11:'absent', 12:'absent', 13:'absent', 14:'absent', 15:'absent', 16:'half_day', 17:'present', 18:'half_day', 19:'late_2', 20:'late_1', 21:'leave', 22:'half_day', 23:'present', 24:'present', 25:'present', 26:'absent', 27:'late_2', 28:'leave', 29:'present' }
            };
            this.set('attendance', attendance);
            this.set('attendance_updated_june2026_v5', true);
            console.log('✅ تم تحديث بيانات الحضور فقط v5');
        }

        this.consolidateNonCashToCash(false);

        // جلب الداتا من السحابة في الخلفية بدون تعطيل واجهة الدخول
        this.cloudSyncDone = false;
        this.cloudSyncPromise = this.loadSupabaseSdkAsync()
            .then(() => this._fetchFromSupabase())
            .then((updated) => {
                this.cloudSyncDone = true;
                this._syncAllToSupabase();
                if (updated && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
                    window.dispatchEvent(new CustomEvent('almahaba-cloud-synced'));
                }
            }).catch(err => {
                this.cloudSyncDone = true;
                console.error('Cloud init error:', err);
            });
    }

    /**
     * تهيئة بيانات الموظفين الافتراضية
     * @private
     */
    _initDefaultEmployees() {
        const employees = [
            {
                id: 1,
                name: 'حاتم',
                baseSalary: 13000,
                leaveBalance: 21,
                phone: '',
                joinDate: '2024-01-01',
                notes: '',
                active: true
            },
            {
                id: 2,
                name: 'خوليو',
                baseSalary: 8000,
                leaveBalance: 21,
                phone: '',
                joinDate: '2024-01-01',
                notes: '',
                active: true
            },
            {
                id: 3,
                name: 'فهد',
                baseSalary: 8000,
                leaveBalance: 21,
                phone: '',
                joinDate: '2024-01-01',
                notes: '',
                active: true
            },
            {
                id: 4,
                name: 'حمص',
                baseSalary: 4000,
                leaveBalance: 21,
                phone: '',
                joinDate: '2024-01-01',
                notes: '',
                active: true
            },
            {
                id: 5,
                name: 'محمد',
                baseSalary: 6000,
                leaveBalance: 21,
                phone: '',
                joinDate: '2024-01-01',
                notes: '',
                active: true
            }
        ];

        this.set('employees', employees);
        this.set('nextEmployeeId', 6);
    }

    /**
     * تهيئة الإعدادات الافتراضية
     * @private
     */
    _initDefaultSettings() {
        const settings = {
            theme: 'dark',
            overtimeRate: 100,       // بدل الأوفرتايم بالجنيه لكل يوم
            workHoursPerDay: 10,     // ساعات العمل اليومية
            weeklyOff: 'sunday',     // يوم الإجازة الأسبوعية
            companyName: 'شركة المحبة لقطع الغيار',
            systemTitle: 'نظام إدارة الحضور والمرتبات'
        };

        this.set('settings', settings);
    }

    /**
     * تهيئة بيانات الحضور الافتراضية لشهر يونيو 2026
     * @private
     */
    _initDefaultAttendance() {
        const month = '2026-06'; // يونيو 2026

        const attendance = {};

        // حاتم (id: 1)
        attendance[1] = { 1:'present', 2:'present', 3:'present', 4:'present', 5:'present', 6:'present', 7:'leave', 8:'present', 9:'present', 10:'present', 11:'present', 12:'present', 13:'present', 14:'leave', 15:'present', 16:'present', 17:'present', 18:'present', 19:'present', 20:'present', 21:'leave', 22:'present', 23:'present', 24:'present', 25:'present', 26:'present', 27:'present', 28:'leave', 29:'present' };

        // خوليو (id: 2)
        attendance[2] = { 1:'late_3', 2:'half_day', 3:'half_day', 4:'half_day', 5:'present', 6:'half_day', 7:'leave', 8:'half_day', 9:'present', 10:'present', 11:'present', 12:'present', 13:'present', 14:'leave', 15:'present', 16:'present', 17:'present', 18:'present', 19:'late_2', 20:'late_1', 21:'leave', 22:'absent', 23:'late_2', 24:'late_2', 25:'half_day', 26:'present', 27:'half_day', 28:'leave', 29:'half_day' };

        // فهد (id: 3)
        attendance[3] = { 1:'absent', 2:'late_2', 3:'late_2', 4:'half_day', 5:'present', 6:'half_day', 7:'leave', 8:'half_day', 9:'half_day', 10:'late_1', 11:'half_day', 12:'absent', 13:'absent', 14:'present', 15:'half_day', 16:'present', 17:'present', 18:'present', 19:'late_2', 20:'late_1', 21:'leave', 22:'present', 23:'late_2', 24:'present', 25:'half_day', 26:'present', 27:'half_day', 28:'leave', 29:'present' };

        // حمص (id: 4)
        attendance[4] = { 1:'absent', 2:'absent', 3:'absent', 4:'absent', 5:'absent', 6:'absent', 7:'leave', 8:'absent', 9:'absent', 10:'absent', 11:'absent', 12:'absent', 13:'absent', 14:'leave', 15:'absent', 16:'absent', 17:'absent', 18:'absent', 19:'absent', 20:'absent', 21:'absent', 22:'absent', 23:'absent', 24:'absent', 25:'absent', 26:'half_day', 27:'half_day', 28:'leave', 29:'present' };

        // محمد (id: 5)
        attendance[5] = { 1:'absent', 2:'absent', 3:'absent', 4:'absent', 5:'absent', 6:'absent', 7:'leave', 8:'absent', 9:'absent', 10:'absent', 11:'absent', 12:'absent', 13:'absent', 14:'absent', 15:'absent', 16:'half_day', 17:'present', 18:'half_day', 19:'late_2', 20:'late_1', 21:'leave', 22:'half_day', 23:'present', 24:'present', 25:'present', 26:'absent', 27:'late_2', 28:'leave', 29:'present' };

        this.saveAttendance(month, attendance);
    }

    /**
     * تهيئة تفاصيل المرتبات الافتراضية لشهر يونيو 2026
     * @private
     */
    _initDefaultSalaryDetails() {
        const month = '2026-06';

        /*
         * هيكل تفاصيل المرتبات:
         * { "employeeId": { advances, bonus, overtimeDays, notes } }
         * الحقول الإضافية مثل السلف والمكافآت يدخلها المستخدم
         */
        const salaryDetails = {
            1: { advances: 0, bonus: 0, overtimeDays: 0, notes: '' },
            2: { advances: 0, bonus: 0, overtimeDays: 0, notes: '' },
            3: { advances: 300, bonus: 0, overtimeDays: 0, notes: 'سلفة 300 جنيه' },
            4: { advances: 0, bonus: 0, overtimeDays: 0, notes: '' },
            5: { advances: 0, bonus: 0, overtimeDays: 0, notes: '' }
        };

        this.saveSalaryDetails(month, salaryDetails);
    }

    /* ═══════════════════════════════════════════════════════════════════════
       عمليات التخزين الأساسية (Core Storage Operations)
       ═══════════════════════════════════════════════════════════════════════ */

    /**
     * قراءة قيمة من التخزين المحلي
     * @param {string} key - مفتاح البيانات
     * @returns {*} القيمة المخزنة أو null
     */
    get(key) {
        if (this._cache && Object.prototype.hasOwnProperty.call(this._cache, key)) {
            return this._cache[key];
        }
        try {
            const raw = localStorage.getItem(this.PREFIX + key);
            const parsed = raw ? JSON.parse(raw) : null;
            if (this._cache) this._cache[key] = parsed;
            return parsed;
        } catch (error) {
            console.error(`❌ خطأ في قراءة المفتاح: ${key}`, error);
            return null;
        }
    }

    /**
     * حفظ قيمة في التخزين المحلي
     * @param {string} key - مفتاح البيانات
     * @param {*} value - القيمة المراد حفظها
     */
    set(key, value) {
        if(key !== 'last_updated') {
            const oldTime = this.get('last_updated') || 0;
            const newTime = Math.max(Date.now(), oldTime + 1);
            this._setLocal('last_updated', newTime);
        }
        this._setLocal(key, value);
        if (key !== 'initialized' && key !== 'last_updated') {
            this._syncToSupabase();
        }
    }

    _setLocal(key, value) {
        try {
            if (this._cache) this._cache[key] = value;
            if (key !== 'last_updated' && key !== 'last_kv_sync' && key !== 'last_kv_count') {
                this._dataVersion++;
                if (key === 'suppliers' || key === 'supplier_txs') {
                    this._partnerBalancesCache = null;
                }
                this._investmentSummaryCache = Object.create(null);
            }
            localStorage.setItem(this.PREFIX + key, JSON.stringify(value));
        } catch (error) {
            console.error(`❌ خطأ في حفظ البيانات: ${key}`, error);
            if (error.name === 'QuotaExceededError') {
                console.error('⚠️ مساحة التخزين ممتلئة!');
            }
        }
    }

    /**
     * حذف قيمة من التخزين المحلي
     * @param {string} key - مفتاح البيانات
     */
    remove(key) {
        if (this._cache) delete this._cache[key];
        this._dataVersion++;
        if (key === 'suppliers' || key === 'supplier_txs') this._partnerBalancesCache = null;
        this._investmentSummaryCache = Object.create(null);
        localStorage.removeItem(this.PREFIX + key);
    }

    /* ═══════════════════════════════════════════════════════════════════════
       إدارة الموظفين (Employee Management)
       ═══════════════════════════════════════════════════════════════════════ */

    /**
     * الحصول على قائمة جميع الموظفين
     * @param {boolean} [activeOnly=true] - إرجاع الموظفين النشطين فقط
     * @returns {Array} قائمة الموظفين
     */
    getEmployees(activeOnly = true) {
        const employees = this.get('employees') || [];
        if (activeOnly) {
            return employees.filter(emp => emp.active !== false);
        }
        return employees;
    }

    /**
     * الحصول على موظف بواسطة المعرف
     * @param {number} id - معرف الموظف
     * @returns {Object|null} بيانات الموظف
     */
    getEmployeeById(id) {
        const employees = this.get('employees') || [];
        return employees.find(emp => emp.id === id) || null;
    }

    /**
     * حفظ/تحديث بيانات موظف
     * @param {Object} employee - بيانات الموظف
     * @returns {Object} الموظف بعد الحفظ
     */
    saveEmployee(employee) {
        const employees = this.get('employees') || [];

        if (employee.id) {
            // تحديث موظف موجود
            const index = employees.findIndex(emp => emp.id === employee.id);
            if (index !== -1) {
                employees[index] = { ...employees[index], ...employee };
                this._upsertRow('employees', employee.id, employees[index]);
            }
        } else {
            // إضافة موظف جديد
            employee.id = Date.now();
            employee.active = true;
            employees.push(employee);
            this._upsertRow('employees', employee.id, employee);
        }

        this.set('employees', employees);
        return employee;
    }

    /**
     * حذف موظف (حذف ناعم - تعطيل)
     * @param {number} id - معرف الموظف
     */
    deleteEmployee(id) {
        const employees = this.get('employees') || [];
        const index = employees.findIndex(emp => emp.id === id);
        if (index !== -1) {
            employees[index].active = false;
            this.set('employees', employees);
            this._upsertRow('employees', id, employees[index]);
        }
    }

    /**
     * حذف موظف نهائياً
     * @param {number} id - معرف الموظف
     */
    hardDeleteEmployee(id) {
        const employees = this.get('employees') || [];
        const filtered = employees.filter(emp => emp.id !== id);
        this.set('employees', filtered);
        this._deleteRow('employees', id);
    }

    /* ═══════════════════════════════════════════════════════════════════════
       إدارة الحضور (Attendance Management)
       ═══════════════════════════════════════════════════════════════════════ */

    /**
     * الحصول على بيانات الحضور لشهر معين
     * @param {string} month - الشهر بصيغة 'YYYY-MM'
     * @returns {Object} بيانات الحضور
     */
    getAttendance(month) {
        return this.get(`attendance_${month}`) || {};
    }

    /**
     * حفظ بيانات الحضور لشهر معين
     * @param {string} month - الشهر بصيغة 'YYYY-MM'
     * @param {Object} data - بيانات الحضور
     */
    saveAttendance(month, data) {
        this.set(`attendance_${month}`, data);
        for (let empId in data) {
            this._upsertRow('attendance', `${month}_${empId}`, data[empId]);
        }
    }

    /**
     * تحديث حضور موظف ليوم معين
     * @param {string} month - الشهر بصيغة 'YYYY-MM'
     * @param {number} employeeId - معرف الموظف
     * @param {number} day - رقم اليوم
     * @param {string} type - نوع الحضور
     */
    updateAttendanceCell(month, employeeId, day, type) {
        const attendance = this.getAttendance(month);
        if (!attendance[employeeId]) {
            attendance[employeeId] = {};
        }

        if (type === '' || type === null || type === undefined) {
            // مسح الحضور
            delete attendance[employeeId][day];
        } else {
            attendance[employeeId][day] = type;
        }

        this.set(`attendance_${month}`, attendance);
        this._upsertRow('attendance', `${month}_${employeeId}`, attendance[employeeId]);
    }

    /**
     * حساب ملخص حضور موظف لشهر معين
     * @param {number} employeeId - معرف الموظف
     * @param {string} month - الشهر بصيغة 'YYYY-MM'
     * @returns {Object} ملخص الحضور
     */
    getAttendanceSummary(employeeId, month) {
        const attendance = this.getAttendance(month);
        const empAttendance = attendance[employeeId] || {};

        const summary = {
            present: 0,        // أيام الحضور الكامل
            absent: 0,         // أيام الغياب
            absentUnexcused: 0, // غياب بدون إذن
            absentExcused: 0,   // غياب بإذن
            leave: 0,          // أيام الإجازة
            officialHoliday: 0, // إجازات رسمية
            errand: 0,         // مأموريات
            halfDay: 0,        // أيام نصف يوم
            lateHours: 0,      // إجمالي ساعات التأخير
            lateDays: 0,       // عدد أيام التأخير
            totalWorked: 0     // إجمالي أيام العمل الفعلية
        };

        for (const [day, type] of Object.entries(empAttendance)) {
            switch (type) {
                case 'present':
                    summary.present++;
                    break;
                case 'absent':
                    summary.absent++;
                    summary.absentUnexcused++;
                    break;
                case 'absent_excused':
                    summary.absentExcused++;
                    summary.absent++;
                    break;
                case 'leave':
                    summary.leave++;
                    break;
                case 'official_holiday':
                    summary.officialHoliday++;
                    break;
                case 'errand':
                    summary.errand++;
                    break;
                case 'half_day':
                    summary.halfDay++;
                    break;
                case 'late_1':
                case 'late_2':
                case 'late_3':
                case 'late_4':
                case 'late_5':
                    // استخراج عدد ساعات التأخير من نوع الحضور
                    const hours = parseInt(type.split('_')[1]);
                    summary.lateHours += hours;
                    summary.lateDays++;
                    break;
            }
        }

        // حساب إجمالي أيام العمل الفعلية
        // الحضور الكامل + المأمورية + أيام التأخير (تحسب حضور) + نصف يوم (0.5)
        summary.totalWorked = summary.present + summary.errand + summary.lateDays + (summary.halfDay * 0.5);

        return summary;
    }

    /* ═══════════════════════════════════════════════════════════════════════
       إدارة المرتبات (Salary Management)
       ═══════════════════════════════════════════════════════════════════════ */

    /**
     * الحصول على تفاصيل المرتبات الإضافية لشهر معين
     * @param {string} month - الشهر بصيغة 'YYYY-MM'
     * @returns {Object} تفاصيل المرتبات
     */
    getSalaryDetails(month) {
        return this.get(`salary_${month}`) || {};
    }

    /**
     * حفظ تفاصيل المرتبات الإضافية لشهر معين
     * @param {string} month - الشهر بصيغة 'YYYY-MM'
     * @param {Object} data - تفاصيل المرتبات
     */
    saveSalaryDetails(month, data) {
        this.set(`salary_${month}`, data);
        for (let empId in data) {
            this._upsertRow('salary_details', `${month}_${empId}`, data[empId]);
        }
    }

    /**
     * تحديث تفاصيل المرتب لموظف واحد فقط في شهر معين
     * @param {string} month - الشهر بصيغة 'YYYY-MM'
     * @param {number} empId - معرف الموظف
     * @param {Object} details - تفاصيل المرتب للموظف
     */
    updateSalaryDetailsForEmployee(month, empId, details) {
        const data = this.getSalaryDetails(month);
        data[empId] = details;
        this.set(`salary_${month}`, data);
        this._upsertRow('salary_details', `${month}_${empId}`, details);
    }

    /**
     * حساب مرتب موظف لشهر معين
     * @param {number} employeeId - معرف الموظف
     * @param {string} month - الشهر بصيغة 'YYYY-MM'
     * @returns {Object} تفاصيل المرتب المحسوب
     */
    calculateSalary(employeeId, month) {
        const employee = this.getEmployeeById(employeeId);
        if (!employee) return null;

        const settings = this.getSettings();
        const summary = this.getAttendanceSummary(employeeId, month);
        const details = this.getSalaryDetails(month);
        const empDetails = details[employeeId] || { advances: 0, bonus: 0, overtimeDays: 0, notes: '' };

        const baseSalary = employee.baseSalary;
        const dailyRate = baseSalary / 30;
        const hourlyRate = dailyRate / settings.workHoursPerDay;

        // حساب الخصومات
        const absenceDeduction = dailyRate * summary.absent;
        const lateDeduction = hourlyRate * summary.lateHours;
        const leaveDeduction = dailyRate * summary.leave; // الإجازات تُخصم من الرصيد

        // حساب البدلات
        const overtimeAllowance = empDetails.overtimeDays * settings.overtimeRate;

        // صافي المرتب
        const totalDeductions = absenceDeduction + lateDeduction + leaveDeduction + empDetails.advances;
        const totalAdditions = empDetails.bonus + overtimeAllowance;
        const netSalary = baseSalary - totalDeductions + totalAdditions;

        return {
            employeeId,
            employeeName: employee.name,
            baseSalary,
            dailyRate,
            hourlyRate,

            // ملخص الحضور
            presentDays: summary.present,
            absentDays: summary.absent,
            leaveDays: summary.leave,
            halfDays: summary.halfDay,
            lateHours: summary.lateHours,
            lateDays: summary.lateDays,
            officialHolidays: summary.officialHoliday,
            errands: summary.errand,
            totalWorked: summary.totalWorked,

            // الخصومات
            absenceDeduction,
            lateDeduction,
            leaveDeduction,

            // الإضافات
            overtimeDays: empDetails.overtimeDays,
            overtimeAllowance,
            bonus: empDetails.bonus,
            advances: empDetails.advances,
            paidBonus: empDetails.paidBonus || 0,

            // الإجماليات
            totalDeductions,
            totalAdditions,
            netSalary,

            notes: empDetails.notes
        };
    }

    /**
     * حساب إجمالي رواتب شهر بالكامل (لتقرير الخزنة ولوحة التحكم ومراجعة السيولة)
     * @param {string} monthKey - الشهر بصيغة 'YYYY-MM'
     * @returns {Object} تفاصيل إجماليات الشهر
     */
    calculateMonthSalaries(monthKey, branchFilter = 'all') {
        if (!monthKey || !monthKey.includes('-')) {
            return { hasData: false, totalNet: 0, totalBase: 0, totalAbsenceDeduction: 0, totalLateDeduction: 0, totalAdvances: 0, totalPaidBonus: 0, totalLeaveDeduction: 0, totalBonus: 0, totalOvertimeAllowance: 0, totalOvertimeDays: 0, employeesCount: 0 };
        }

        const allEmps = this.getEmployees(true);
        const employees = (branchFilter && branchFilter !== 'all') ? allEmps.filter(e => (e.branch || 'almahaba') === branchFilter) : allEmps;
        const attendance = this.getAttendance(monthKey) || {};
        const salaryDetails = this.getSalaryDetails(monthKey) || {};
        const settings = this.getSettings();

        const hasAttendance = Object.keys(attendance).length > 0;
        const hasSalaryDetails = Object.keys(salaryDetails).length > 0;
        if (!hasAttendance && !hasSalaryDetails) {
            return {
                hasData: false,
                month: monthKey,
                totalNet: 0,
                totalBase: 0,
                totalAbsenceDeduction: 0,
                totalLateDeduction: 0,
                totalAdvances: 0,
                totalPaidBonus: 0,
                totalLeaveDeduction: 0,
                totalBonus: 0,
                totalOvertimeAllowance: 0,
                totalOvertimeDays: 0,
                employeesCount: 0
            };
        }

        const [year, month] = monthKey.split('-').map(Number);
        const daysInMonth = new Date(year, month, 0).getDate();
        
        const dayMap = {
            'الأحد': 0, 'الإثنين': 1, 'الثلاثاء': 2, 'الأربعاء': 3,
            'الخميس': 4, 'الجمعة': 5, 'السبت': 6,
            'sunday': 0, 'monday': 1, 'tuesday': 2, 'wednesday': 3,
            'thursday': 4, 'friday': 5, 'saturday': 6
        };
        const weeklyOff = dayMap[settings.weeklyOff] ?? 0;
        const workHours = settings.workHours || settings.workHoursPerDay || 10;
        const overtimeRate = settings.overtimeRate || 100;

        let totalNet = 0;
        let totalBase = 0;
        let totalAbsenceDeduction = 0;
        let totalLateDeduction = 0;
        let totalAdvances = 0;
        let totalPaidBonus = 0;
        let totalLeaveDeduction = 0;
        let totalBonus = 0;
        let totalOvertimeAllowance = 0;
        let totalOvertimeDays = 0;

        employees.forEach(emp => {
            const empAtt = attendance[emp.id] || {};
            const empSalary = salaryDetails[emp.id] || {};

            let absentDays = 0;
            let lateHours = 0;

            for (let d = 1; d <= daysInMonth; d++) {
                const date = new Date(year, month - 1, d);
                if (date.getDay() === weeklyOff) continue;

                const status = empAtt[d] || empAtt[String(d)];
                if (!status) continue;

                switch (status) {
                    case 'half_day':
                        absentDays += 0.5;
                        break;
                    case 'absent':
                    case 'absent_excused':
                        absentDays += 1;
                        break;
                    default:
                        if (typeof status === 'string' && status.startsWith('late_')) {
                            lateHours += parseInt(status.split('_')[1]) || 0;
                        }
                }
            }

            const dailyRate = emp.baseSalary / 30;
            const hourlyRate = dailyRate / workHours;
            const absenceDeduction = Math.round(dailyRate * absentDays * 100) / 100;
            const lateDeduction = Math.round(hourlyRate * lateHours * 100) / 100;

            const advances = Number(empSalary.advances) || 0;
            const paidBonus = Number(empSalary.paidBonus) || 0;
            const bonus = Number(empSalary.bonus) || 0;
            const overtimeDays = Number(empSalary.overtimeDays) || 0;
            const overtimeAllowance = Math.round(overtimeDays * overtimeRate * 100) / 100;
            const leaveDeduction = Number(empSalary.leaveDeduction) || 0;

            const netSalary = Math.round((
                emp.baseSalary - absenceDeduction - lateDeduction - advances - leaveDeduction + bonus + overtimeAllowance
            ) * 100) / 100;

            if (netSalary > 0) {
                totalNet += netSalary;
            }
            totalBase += emp.baseSalary;
            totalAbsenceDeduction += absenceDeduction;
            totalLateDeduction += lateDeduction;
            totalAdvances += advances;
            totalPaidBonus += paidBonus;
            totalLeaveDeduction += leaveDeduction;
            totalBonus += bonus;
            totalOvertimeAllowance += overtimeAllowance;
            totalOvertimeDays += overtimeDays;
        });

        return {
            hasData: true,
            month: monthKey,
            totalNet: Math.round(totalNet * 100) / 100,
            totalBase: Math.round(totalBase * 100) / 100,
            totalAbsenceDeduction: Math.round(totalAbsenceDeduction * 100) / 100,
            totalLateDeduction: Math.round(totalLateDeduction * 100) / 100,
            totalAdvances: Math.round(totalAdvances * 100) / 100,
            totalPaidBonus: Math.round(totalPaidBonus * 100) / 100,
            totalLeaveDeduction: Math.round(totalLeaveDeduction * 100) / 100,
            totalBonus: Math.round(totalBonus * 100) / 100,
            totalOvertimeAllowance: Math.round(totalOvertimeAllowance * 100) / 100,
            totalOvertimeDays,
            employeesCount: employees.length
        };
    }

    /* ═══════════════════════════════════════════════════════════════════════
       الإعدادات (Settings)
       ═══════════════════════════════════════════════════════════════════════ */

    /**
     * الحصول على الإعدادات
     * @returns {Object} الإعدادات الحالية
     */
    getSettings() {
        return this.get('settings') || {
            theme: 'dark',
            overtimeRate: 100,
            workHoursPerDay: 10,
            weeklyOff: 'sunday',
            companyName: 'شركة المحبة لقطع الغيار',
            systemTitle: 'نظام إدارة الحضور والمرتبات'
        };
    }

    /**
     * حفظ الإعدادات
     * @param {Object} settings - الإعدادات المحدثة
     */
    saveSettings(settings) {
        const current = this.getSettings();
        this.set('settings', { ...current, ...settings });
        this._upsertRow('settings', 'global', this.get('settings'));
        
        // التهيئة لـ IndexedDB للصور والمرفقات
        this.initIndexedDB().catch(e => console.error('Failed to init IndexedDB', e));
    }

    /* ═══════════════════════════════════════════════════════════════════════
       5. الأرشيف والتصدير
       ═══════════════════════════════════════════════════════════════════════ */

    /* ═══════════════════════════════════════════════════════════════════════
       إدارة المستخدمين والصلاحيات (Auth & RBAC)
       ═══════════════════════════════════════════════════════════════════════ */
    
    getUsers() {
        let users = this.get('users');
        if (!users || !Array.isArray(users) || users.length === 0) {
            users = [{
                id: 1,
                username: 'admin',
                password: '123',
                name: 'المدير الرئيسي',
                role: 'admin',
                assignedBranch: 'all',
                permissions: ['*']
            }];
            this.set('users', users);
        } else if (!users.some(u => (u.username || '').toLowerCase() === 'admin')) {
            users.unshift({
                id: 1,
                username: 'admin',
                password: '123',
                name: 'المدير الرئيسي',
                role: 'admin',
                assignedBranch: 'all',
                permissions: ['*']
            });
            this.set('users', users);
        }

        if (!this.get('branch_users_seeded_v1')) {
            let changed = false;
            if (!users.some(u => (u.username || '').toLowerCase() === 'mahaba')) {
                users.push({
                    id: 2,
                    username: 'mahaba',
                    password: '123',
                    name: 'كاشير محل المحبة',
                    role: 'user',
                    assignedBranch: 'almahaba',
                    permissions: ['treasury', 'suppliers', 'attendance']
                });
                changed = true;
            }
            if (!users.some(u => (u.username || '').toLowerCase() === 'cheri')) {
                users.push({
                    id: 3,
                    username: 'cheri',
                    password: '123',
                    name: 'كاشير بيت الشيري',
                    role: 'user',
                    assignedBranch: 'cheri',
                    permissions: ['treasury', 'suppliers', 'attendance']
                });
                changed = true;
            }
            if (changed) {
                this.set('users', users);
            }
            this._setLocal('branch_users_seeded_v1', true);
        }

        return users;
    }

    getUser(id) {
        return this.getUsers().find(u => u.id == id);
    }

    getUserByUsername(username) {
        if (!username) return null;
        const clean = username.trim().toLowerCase();
        return this.getUsers().find(u => (u.username || '').trim().toLowerCase() === clean);
    }

    addUser(user) {
        const users = this.getUsers();
        if (users.find(u => u.username === user.username)) {
            throw new Error('اسم المستخدم موجود مسبقاً');
        }
        user.id = Date.now();
        users.push(user);
        this.set('users', users);
        this._upsertRow('users', user.id, user);
    }

    updateUser(id, data) {
        const users = this.getUsers();
        const index = users.findIndex(u => u.id == id);
        if (index !== -1) {
            // Check username conflict
            if (data.username && data.username !== users[index].username) {
                if (users.find(u => u.username === data.username)) {
                    throw new Error('اسم المستخدم موجود مسبقاً');
                }
            }
            users[index] = { ...users[index], ...data };
            this.set('users', users);
            this._upsertRow('users', users[index].id, users[index]);
        }
    }

    deleteUser(id) {
        const users = this.getUsers();
        // Prevent deleting the main admin (id: 1)
        if (id == 1) throw new Error('لا يمكن حذف المدير الرئيسي');
        const newUsers = users.filter(u => u.id != id);
        this.set('users', newUsers);
        this._deleteRow('users', id);
    }

    login(username, password) {
        if (!username || !password) return false;
        const cleanUser = username.trim().toLowerCase();
        const cleanPass = String(password).trim();

        // 1. Check in database users
        const user = this.getUserByUsername(cleanUser);
        if (user && String(user.password).trim() === cleanPass) {
            // Remove password from session
            const { password: _, ...sessionUser } = user;
            sessionStorage.setItem(this.PREFIX + 'currentUser', JSON.stringify(sessionUser));
            return true;
        }

        // 2. Emergency Hardcoded Fallback for Admin (Always Works)
        if (cleanUser === 'admin' && cleanPass === '123') {
            const adminUser = {
                id: 1,
                username: 'admin',
                name: 'المدير الرئيسي',
                role: 'admin',
                permissions: ['*']
            };
            const users = this.get('users') || [];
            if (!users.some(u => (u.username || '').toLowerCase() === 'admin')) {
                users.unshift({ ...adminUser, password: '123' });
                this.set('users', users);
            }
            sessionStorage.setItem(this.PREFIX + 'currentUser', JSON.stringify(adminUser));
            return true;
        }

        return false;
    }

    logout() {
        sessionStorage.removeItem(this.PREFIX + 'currentUser');
    }

    getCurrentUser() {
        const userStr = sessionStorage.getItem(this.PREFIX + 'currentUser');
        return userStr ? JSON.parse(userStr) : null;
    }

    hasPermission(permission) {
        const user = this.getCurrentUser();
        if (!user) return false;
        if (user.permissions.includes('*')) return true; // Super Admin
        return user.permissions.includes(permission);
    }

    _auditInfo() {
        const user = this.getCurrentUser();
        return {
            createdBy: user ? user.name : 'مجهول',
            createdAt: new Date().toISOString()
        };
    }

    /* ═══════════════════════════════════════════════════════════════════════
       2. الموظفين (Employees)
       ═══════════════════════════════════════════════════════════════════════ */
    /* ═══════════════════════════════════════════════════════════════════════
       الفروع والمحلات (Stores / Branches)
       ═══════════════════════════════════════════════════════════════════════ */
    getStores() {
        return [
            { id: 'almahaba', name: 'محل المحبة', icon: '🏪' },
            { id: 'cheri', name: 'بيت الشيري', icon: '🍒' }
        ];
    }

    getActiveStore() {
        const user = this.getCurrentUser();
        if (user && !this.hasPermission('*') && user.assignedBranch && user.assignedBranch !== 'all') {
            return user.assignedBranch;
        }
        return localStorage.getItem('almahaba_active_store') || 'all';
    }

    setActiveStore(storeId) {
        localStorage.setItem('almahaba_active_store', storeId || 'all');
    }

    getStoreName(storeId) {
        if (storeId === 'cheri') return 'بيت الشيري';
        if (storeId === 'almahaba') return 'محل المحبة';
        return 'مجمع (المحبة + بيت الشيري)';
    }

    getAllPartnerBalances() {
        if (this._partnerBalancesCache && this._partnerBalancesVersion === this._dataVersion) {
            return this._partnerBalancesCache;
        }
        const suppliers = this.get('suppliers') || [];
        const txs = this.get('supplier_txs') || [];
        const map = Object.create(null);

        for (let i = 0; i < suppliers.length; i++) {
            const sup = suppliers[i];
            const initialAlmahaba = sup.initialBalanceAlmahaba !== undefined
                ? parseFloat(sup.initialBalanceAlmahaba || 0)
                : parseFloat(sup.initialBalance || 0);
            const initialCheri = parseFloat(sup.initialBalanceCheri || 0);
            map[String(sup.id)] = { almahaba: initialAlmahaba, cheri: initialCheri, total: 0 };
        }

        for (let i = 0; i < txs.length; i++) {
            const t = txs[i];
            const entry = map[String(t.supplierId)];
            if (!entry) continue;
            const branch = t.branch || 'almahaba';
            const amt = parseFloat(t.amount || 0);
            const tp = String(t.type || '').toLowerCase();
            if (tp === 'purchase' || tp === 'debit' || tp === 'فاتورة شراء') {
                if (branch === 'cheri') entry.cheri += amt;
                else entry.almahaba += amt;
            } else if (tp === 'payment' || tp === 'credit' || tp === 'سداد' || tp === 'return' || tp === 'مرتجع' || tp === 'sales_to_supplier') {
                if (branch === 'cheri') entry.cheri -= amt;
                else entry.almahaba -= amt;
            }
        }

        for (const k in map) {
            map[k].total = map[k].almahaba + map[k].cheri;
        }

        this._partnerBalancesCache = map;
        this._partnerBalancesVersion = this._dataVersion;
        return map;
    }

    getPartnerBalances(supplierId) {
        const b = this.getAllPartnerBalances()[String(supplierId)];
        return b ? { almahaba: b.almahaba, cheri: b.cheri, total: b.total } : { almahaba: 0, cheri: 0, total: 0 };
    }

    getSuppliers() {
        const list = this.get('suppliers') || [];
        return list.slice();
    }

    saveSupplier(supplier) {
        const suppliers = this.getSuppliers();
        if (supplier.id) {
            const index = suppliers.findIndex(s => s.id == supplier.id);
            if (index !== -1) {
                // Keep the original createdBy if it exists
                supplier.createdBy = suppliers[index].createdBy;
                supplier.createdAt = suppliers[index].createdAt;
                suppliers[index] = { ...suppliers[index], ...supplier };
            }
        } else {
            supplier.id = Date.now();
            Object.assign(supplier, this._auditInfo());
            suppliers.push(supplier);
        }
        this.set('suppliers', suppliers);
        this._upsertRow('suppliers', supplier.id, supplier);
        return supplier.id;
    }

    addSupplier(supplier) {
        const suppliers = this.getSuppliers();
        supplier.id = Date.now();
        Object.assign(supplier, this._auditInfo());
        suppliers.push(supplier);
        this.set('suppliers', suppliers);
        this._upsertRow('suppliers', supplier.id, supplier);
    }

    deleteSupplier(id) {
        let suppliers = this.getSuppliers();
        suppliers = suppliers.filter(s => s.id != id);
        this.set('suppliers', suppliers);
        this._deleteRow('suppliers', id);
        this.deleteImage(id).catch(e => console.error('Failed to delete supplier image', e));
    }

    mergeSuppliers(targetId, sourceId) {
        if (!targetId || !sourceId || String(targetId) === String(sourceId)) return false;
        const suppliers = this.getSuppliers();
        const tIdx = suppliers.findIndex(s => String(s.id) === String(targetId));
        const sIdx = suppliers.findIndex(s => String(s.id) === String(sourceId));
        if (tIdx === -1 || sIdx === -1) return false;

        const target = { ...suppliers[tIdx] };
        const source = suppliers[sIdx];

        const tAlm = target.initialBalanceAlmahaba !== undefined ? parseFloat(target.initialBalanceAlmahaba || 0) : parseFloat(target.initialBalance || 0);
        const sAlm = source.initialBalanceAlmahaba !== undefined ? parseFloat(source.initialBalanceAlmahaba || 0) : parseFloat(source.initialBalance || 0);
        const tCheri = parseFloat(target.initialBalanceCheri || 0);
        const sCheri = parseFloat(source.initialBalanceCheri || 0);

        target.initialBalanceAlmahaba = tAlm + sAlm;
        target.initialBalanceCheri = tCheri + sCheri;
        target.initialBalance = target.initialBalanceAlmahaba + target.initialBalanceCheri;
        if (!target.phone && source.phone) target.phone = source.phone;
        if (target.partnerType && source.partnerType && target.partnerType !== source.partnerType) {
            target.partnerType = 'both';
        }
        target.branch = 'both';

        suppliers[tIdx] = target;
        const filteredSuppliers = suppliers.filter(s => String(s.id) !== String(sourceId));
        this.set('suppliers', filteredSuppliers);
        this._upsertRow('suppliers', target.id, target);
        this._deleteRow('suppliers', source.id);

        const txs = this.get('supplier_txs') || [];
        const updatedTxs = txs.map(tx => {
            if (String(tx.supplierId) === String(sourceId)) {
                const moved = { ...tx, supplierId: target.id };
                this._upsertRow('supplier_txs', moved.id, moved);
                return moved;
            }
            return tx;
        });
        this.set('supplier_txs', updatedTxs);
        return true;
    }
    getSupplierTxs() {
        const txs = this.get('supplier_txs') || [];
        if (!txs._branchNormalized) {
            for (let i = 0; i < txs.length; i++) {
                if (!txs[i].branch) txs[i].branch = 'almahaba';
            }
            txs._branchNormalized = true;
        }
        return txs.slice();
    }

    addSupplierTx(tx) {
        const txs = this.get('supplier_txs') || [];
        tx.id = Date.now();
        if (!tx.branch) {
            const active = this.getActiveStore();
            tx.branch = (active === 'cheri' ? 'cheri' : 'almahaba');
        }
        Object.assign(tx, this._auditInfo());
        txs.push(tx);
        this.set('supplier_txs', txs);
        this._upsertRow('supplier_txs', tx.id, tx);
        return tx.id;
    }

    updateSupplierTx(id, newData) {
        const txs = this.getSupplierTxs();
        const index = txs.findIndex(t => t.id == id);
        if (index !== -1) {
            txs[index] = { ...txs[index], ...newData, ...this._auditInfo() }; // Audit update
            this.set('supplier_txs', txs);
            this._upsertRow('supplier_txs', id, txs[index]);
        }
    }

    deleteSupplierTx(id) {
        let txs = this.getSupplierTxs();
        txs = txs.filter(t => t.id != id);
        this.set('supplier_txs', txs);
        this._deleteRow('supplier_txs', id);
        this.deleteImage(id).catch(e => console.error(e));
    }

    /* ═══════════════════════════════════════════════════════════════════════
       7. الخزنة (Treasury)
       ═══════════════════════════════════════════════════════════════════════ */
    getTreasuryTxs() {
        const txs = this.get('treasury_txs') || [];
        if (!txs._branchNormalized) {
            for (let i = 0; i < txs.length; i++) {
                if (!txs[i].branch) txs[i].branch = 'almahaba';
            }
            txs._branchNormalized = true;
        }
        return txs.slice();
    }

    addTreasuryTx(tx) {
        const txs = this.get('treasury_txs') || [];
        tx.id = Date.now();
        if (!tx.branch) {
            const active = this.getActiveStore();
            tx.branch = (active === 'cheri' ? 'cheri' : 'almahaba');
        }
        Object.assign(tx, this._auditInfo());
        txs.push(tx);
        this.set('treasury_txs', txs);
        this._upsertRow('treasury_txs', tx.id, tx);
        return tx.id;
    }

    updateTreasuryTx(id, newData) {
        const txs = this.getTreasuryTxs();
        const index = txs.findIndex(t => t.id == id);
        if (index !== -1) {
            txs[index] = { ...txs[index], ...newData, ...this._auditInfo() };
            this.set('treasury_txs', txs);
            this._upsertRow('treasury_txs', id, txs[index]);
        }
    }

    deleteTreasuryTx(id) {
        let txs = this.getTreasuryTxs();
        txs = txs.filter(t => t.id != id);
        this.set('treasury_txs', txs);
        this._deleteRow('treasury_txs', id);
        this.deleteImage(id).catch(e => console.error(e));
    }

    async _initIndexedDB() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open('AlMahaba_DB', 1);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve(request.result);
            request.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains('images')) {
                    db.createObjectStore('images');
                }
            };
        });
    }

    async saveImage(id, dataUrl) {
        const db = await this._initIndexedDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction('images', 'readwrite');
            const store = tx.objectStore('images');
            const request = store.put(dataUrl, id.toString());
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    }

    async getImage(id) {
        const db = await this._initIndexedDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction('images', 'readonly');
            const store = tx.objectStore('images');
            const request = store.get(id.toString());
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async deleteImage(id) {
        const db = await this._initIndexedDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction('images', 'readwrite');
            const store = tx.objectStore('images');
            const request = store.delete(id.toString());
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    }

    /**
     * الحصول على قائمة الأرشيف
     * @returns {Array} قائمة الأشهر المؤرشفة
     */
    getArchive() {
        return this.get('archive') || [];
    }

    /**
     * أرشفة شهر معين
     * @param {string} month - الشهر بصيغة 'YYYY-MM'
     * @returns {Object} بيانات الأرشيف
     */
    archiveMonth(month) {
        const archive = this.getArchive();

        // التحقق من عدم وجود أرشيف مسبق لنفس الشهر
        const existing = archive.find(a => a.month === month);
        if (existing) {
            // تحديث الأرشيف الموجود
            existing.attendance = this.getAttendance(month);
            existing.salaryDetails = this.getSalaryDetails(month);
            existing.employees = this.getEmployees(false);
            existing.updatedAt = new Date().toISOString();
        } else {
            // إنشاء أرشيف جديد
            archive.push({
                month,
                attendance: this.getAttendance(month),
                salaryDetails: this.getSalaryDetails(month),
                employees: this.getEmployees(false),
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            });
        }

        // ترتيب حسب الشهر تنازلياً
        archive.sort((a, b) => b.month.localeCompare(a.month));
        this.set('archive', archive);
        if(archive.length > 0) Object.assign(archive[0], this._auditInfo());
        if(archive.length > 0) this._upsertRow('archive', archive[0].month, archive[0]);

        return archive;
    }

    /**
     * حذف أرشيف شهر
     * @param {string} month - الشهر بصيغة 'YYYY-MM'
     */
    deleteArchive(month) {
        const archive = this.getArchive();
        const filtered = archive.filter(a => a.month !== month);
        this.set('archive', filtered);
        this._deleteRow('archive', month);
    }

    /**
     * استعادة بيانات من الأرشيف
     * @param {string} month - الشهر بصيغة 'YYYY-MM'
     */
    restoreFromArchive(month) {
        const archive = this.getArchive();
        const entry = archive.find(a => a.month === month);
        if (entry) {
            this.saveAttendance(month, entry.attendance);
            this.saveSalaryDetails(month, entry.salaryDetails);
        }
    }

    /* ═══════════════════════════════════════════════════════════════════════
       التصدير والاستيراد (Export & Import)
       ═══════════════════════════════════════════════════════════════════════ */

    /**
     * تصدير جميع البيانات كملف JSON
     * @returns {Object} جميع بيانات النظام
     */
    exportData() {
        const allData = {};
        const prefix = this.PREFIX;

        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key.startsWith(prefix)) {
                const cleanKey = key.replace(prefix, '');
                try {
                    allData[cleanKey] = JSON.parse(localStorage.getItem(key));
                } catch {
                    allData[cleanKey] = localStorage.getItem(key);
                }
            }
        }

        return {
            exportDate: new Date().toISOString(),
            version: this.VERSION,
            appName: 'شركة المحبة لقطع الغيار - نظام الحضور والمرتبات',
            data: allData
        };
    }

    /**
     * استيراد بيانات من ملف JSON
     * @param {string} jsonString - البيانات المستوردة كـ JSON string
     * @returns {boolean} نجاح العملية
     */
    importData(input) {
        try {
            let parsed;
            if (typeof input === 'string') {
                parsed = JSON.parse(input);
            } else if (typeof input === 'object' && input !== null) {
                parsed = input;
            } else {
                return false;
            }

            if (!parsed) return false;

            // إذا كان الملف يحتوي على كائن data داخله (الناتج من exportData)
            const source = (parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)) 
                ? parsed.data 
                : parsed;

            // مسح أي بيانات قديمة لمنع التداخل
            this.clearAll();

            // حفظ كل جدول وبيان في مكانه الصحيح
            Object.keys(source).forEach(key => {
                if (key !== 'exportDate' && key !== 'appName') {
                    this._setLocal(key, source[key]);
                }
            });

            this._setLocal('initialized', true);
            if (window.reconcileCheriSuppliers) {
                window.reconcileCheriSuppliers();
            }
            this.consolidateNonCashToCash(false);
            this._setLocal('skip_cloud_fetch_until', Date.now() + 30000);
            this._lastImportSyncPromise = this.syncAllLocalToCloud();
            console.log('✅ تم استيراد جميع البيانات بنجاح من النسخة الاحتياطية');
            return true;
        } catch (e) {
            console.error('خطأ في استيراد البيانات:', e);
            return false;
        }
    }

    async syncAllLocalToCloud() {
        if (this._activeFullCloudSync) return this._activeFullCloudSync;
        this._activeFullCloudSync = (async () => {
            try {
                if (!this.supabase) await this.loadSupabaseSdkAsync();
                if (!this.supabase) return false;

                const arrayTables = [
                    'users', 'employees', 'suppliers', 'supplier_txs',
                    'treasury_txs', 'inventory', 'cash_closings', 'cheri_partner_txs'
                ];
                for (const tbl of arrayTables) {
                    const list = this.get(tbl);
                    if (Array.isArray(list) && list.length > 0) {
                        await this._upsertRowsBatch(tbl, list);
                    }
                }

                const archive = this.get('archive');
                if (Array.isArray(archive) && archive.length > 0) {
                    await this._upsertRowsBatch('archive', archive, (a) => a.month);
                }

                const settings = this.get('settings');
                if (settings) {
                    await this._upsertRow('settings', 'global', settings);
                }

                const attRows = [];
                const salRows = [];
                for (let i = 0; i < localStorage.length; i++) {
                    const fullKey = localStorage.key(i);
                    if (!fullKey || !fullKey.startsWith(this.PREFIX)) continue;
                    const cleanKey = fullKey.replace(this.PREFIX, '');
                    if (cleanKey.startsWith('attendance_') && !cleanKey.startsWith('attendance_updated_')) {
                        const m = cleanKey.replace('attendance_', '');
                        const val = this.get(cleanKey);
                        if (val && typeof val === 'object') {
                            for (const empId in val) {
                                attRows.push({ id: `${m}_${empId}`, data: val[empId] });
                            }
                        }
                    } else if (cleanKey.startsWith('salary_details_')) {
                        const m = cleanKey.replace('salary_details_', '');
                        const val = this.get(cleanKey);
                        if (val && typeof val === 'object') {
                            for (const empId in val) {
                                salRows.push({ id: `${m}_${empId}`, data: val[empId] });
                            }
                        }
                    }
                }

                if (attRows.length > 0) {
                    await this._upsertRowsBatch('attendance', attRows, (r) => r.id, (r) => r.data);
                }
                if (salRows.length > 0) {
                    await this._upsertRowsBatch('salary_details', salRows, (r) => r.id, (r) => r.data);
                }
                this._setLocal('last_kv_sync', Date.now());
                console.log('☁️ تم رفع النسخة الاحتياطية كاملة إلى السحابة بنجاح');
                return true;
            } catch (err) {
                console.error('syncAllLocalToCloud error:', err);
                return false;
            } finally {
                this._activeFullCloudSync = null;
            }
        })();
        return this._activeFullCloudSync;
    }

    /**
     * مسح جميع بيانات التطبيق
     */
    clearAll() {
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key.startsWith(this.PREFIX)) {
                keysToRemove.push(key);
            }
        }
        keysToRemove.forEach(key => localStorage.removeItem(key));
        this._cache = Object.create(null);
        this._dataVersion++;
        this._partnerBalancesCache = null;
        this._investmentSummaryCache = Object.create(null);
    }

    /**
     * إعادة تعيين قاعدة البيانات (مسح + إعادة تهيئة)
     */
    reset() {
        this.clearAll();
        this.init();
    }

    /* ═══════════════════════════════════════════════════════════════════════
       أدوات مساعدة (Utilities)
       ═══════════════════════════════════════════════════════════════════════ */

    /**
     * الحصول على قائمة الأشهر المتاحة (التي بها بيانات حضور)
     * @returns {Array<string>} قائمة الأشهر بصيغة 'YYYY-MM'
     */
    getAvailableMonths() {
        const months = new Set();
        const prefix = this.PREFIX + 'attendance_';

        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key.startsWith(prefix)) {
                months.add(key.replace(prefix, ''));
            }
        }

        // إضافة الشهر الحالي دائماً
        const now = new Date();
        const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        months.add(currentMonth);

        // ترتيب تنازلياً
        return Array.from(months).sort((a, b) => b.localeCompare(a));
    }
    /* ═══════════════════════════════════════════════════════════════════════
       تقفيل الخزنة اليومي وصلاحية الفروع (Cash Closings & Branch Lock)
       ═══════════════════════════════════════════════════════════════════════ */
    getUserAssignedBranch() {
        const user = this.getCurrentUser();
        if (!user) return 'all';
        if (this.hasPermission('*')) return 'all';
        return user.assignedBranch || 'all';
    }

    isBranchLocked() {
        const assigned = this.getUserAssignedBranch();
        return assigned === 'almahaba' || assigned === 'cheri';
    }

    getCashClosings() {
        return this.get('cash_closings') || [];
    }

    addCashClosing(closing) {
        const list = this.getCashClosings();
        const item = {
            id: Date.now(),
            branch: closing.branch || (this.getActiveStore() === 'cheri' ? 'cheri' : 'almahaba'),
            date: closing.date || new Date().toISOString().split('T')[0],
            openingCash: parseFloat(closing.openingCash || 0),
            expectedCash: parseFloat(closing.expectedCash || 0),
            actualCash: parseFloat(closing.actualCash || 0),
            variance: parseFloat(closing.variance || 0),
            expectedVisa: parseFloat(closing.expectedVisa || 0),
            expectedInstapay: parseFloat(closing.expectedInstapay || 0),
            expectedVF: parseFloat(closing.expectedVF || 0),
            totalSales: parseFloat(closing.totalSales || 0),
            totalExpenses: parseFloat(closing.totalExpenses || 0),
            totalReturns: parseFloat(closing.totalReturns || 0),
            totalSupplierPayments: parseFloat(closing.totalSupplierPayments || 0),
            notes: closing.notes || '',
            ...this._auditInfo()
        };
        list.push(item);
        this.set('cash_closings', list);
        this._upsertRow('cash_closings', item.id, item);
        return item;
    }

    deleteCashClosing(id) {
        const list = this.getCashClosings().filter(c => c.id != id);
        this.set('cash_closings', list);
        this._deleteRow('cash_closings', id);
    }


        // ══════════════════════════════════════════════════════════════════════════
    // إدارة المخزن ومعادلة الاستثمار (Inventory & Investment Analytics)
    // ══════════════════════════════════════════════════════════════════════════

    getInventory(branch = null) {
        const list = this.get('inventory') || [];
        if (!branch || branch === 'all') return list.slice();
        return list.filter(i => (i.branch || 'almahaba') === branch);
    }

    saveInventoryItem(item) {
        const list = this.get('inventory') || [];
        const branch = item.branch || 'cheri';
        const id = item.id || `inv_${branch}_${item.code || Date.now()}`;
        const normalized = {
            ...item,
            id,
            branch,
            qty: parseFloat(item.qty) || 0,
            costPrice: parseFloat(item.costPrice) || 0,
            sellPrice: parseFloat(item.sellPrice) || 0,
            soldQty: parseFloat(item.soldQty) || 0,
            soldRevenue: parseFloat(item.soldRevenue) || 0,
                isImportPlaceholder: !!item.isImportPlaceholder,
                isLabor: !!item.isLabor,
            updatedAt: new Date().toISOString()
        };
        const idx = list.findIndex(i => i.id == id);
        if (idx !== -1) list[idx] = normalized;
        else list.push(normalized);
        this.set('inventory', list);
        this._upsertRow('inventory', id, normalized);
        return normalized;
    }

    deleteInventoryItem(id) {
        const list = (this.get('inventory') || []).filter(i => i.id != id);
        this.set('inventory', list);
        this._deleteRow('inventory', id);
    }

    bulkImportInventory(items, branch = 'cheri') {
        const list = this.get('inventory') || [];
        const byKey = {};
        list.forEach((it, idx) => { byKey[`${it.branch || 'almahaba'}_${it.code}`] = idx; });

        for (const item of items) {
            const code = String(item.code || '').trim();
            if (!code) continue;
            const id = item.id || `inv_${branch}_${code}`;
            const normalized = {
                id,
                code,
                name: item.name || '',
                branch,
                qty: parseFloat(item.qty) || 0,
                costPrice: parseFloat(item.costPrice) || 0,
                sellPrice: parseFloat(item.sellPrice) || 0,
                soldQty: parseFloat(item.soldQty) || 0,
                soldRevenue: parseFloat(item.soldRevenue) || 0,
                isImportPlaceholder: !!item.isImportPlaceholder,
                isLabor: !!item.isLabor,
                updatedAt: new Date().toISOString()
            };
            const k = `${branch}_${code}`;
            if (byKey[k] !== undefined) list[byKey[k]] = normalized;
            else {
                byKey[k] = list.length;
                list.push(normalized);
            }
        }
        this.set('inventory', list);
        return list.length;
    }

    adjustStock(code, branch, qtyDelta, revenueDelta = 0) {
        const list = this.get('inventory') || [];
        const idx = list.findIndex(i => String(i.code) === String(code) && (i.branch || 'almahaba') === branch);
        if (idx === -1) return null;
        list[idx].qty = Math.round(((parseFloat(list[idx].qty) || 0) + qtyDelta) * 100) / 100;
        if (qtyDelta < 0) {
            list[idx].soldQty = Math.round(((parseFloat(list[idx].soldQty) || 0) + Math.abs(qtyDelta)) * 100) / 100;
            list[idx].soldRevenue = Math.round(((parseFloat(list[idx].soldRevenue) || 0) + revenueDelta) * 100) / 100;
        }
        this.set('inventory', list);
        return list[idx];
    }

    getInvestmentSummary(branch = 'all') {
        if (this._investmentSummaryVersion !== this._dataVersion) {
            this._investmentSummaryCache = Object.create(null);
            this._investmentSummaryVersion = this._dataVersion;
        }
        if (this._investmentSummaryCache[branch]) {
            return this._investmentSummaryCache[branch];
        }
        const items = this.getInventory(branch);
        let totalStockCost = 0;
        let totalSellValue = 0;
        let totalUnits = 0;
        let negativeStockCount = 0;
        let lowStockCount = 0;
        let stagnantCount = 0;
        let cogs = 0;
        let invCogsMahaba = 0;
        let invSoldRevMahaba = 0;
        let invCogsCheri = 0;

        let laborRevenue = 0;
        let importRevenue = 0;
        for (const it of items) {
            const qty = parseFloat(it.qty) || 0;
            const cost = parseFloat(it.costPrice) || 0;
            const sell = parseFloat(it.sellPrice) || 0;
            const soldQty = parseFloat(it.soldQty) || 0;
            const soldRev = parseFloat(it.soldRevenue) || 0;
            const isCheriItem = (it.branch || 'almahaba') === 'cheri';

            if (it.isLabor) {
                laborRevenue += soldRev;
                if (!isCheriItem) invSoldRevMahaba += soldRev;
                continue;
            }
            if (it.isImportPlaceholder) {
                importRevenue += soldRev;
                // هامش ربح 30% لبند استيراد 1 و 2 و 3 => التكلفة التقديرية 70% من سعر البيع
                const impCogs = cost > 0 ? (soldQty * cost) : (soldRev * 0.70);
                cogs += impCogs;
                if (isCheriItem) invCogsCheri += impCogs;
                else { invCogsMahaba += impCogs; invSoldRevMahaba += soldRev; }
                continue;
            }

            totalStockCost += qty * cost;
            if (qty > 0) {
                totalSellValue += qty * sell;
                totalUnits += qty;
            }
            if (qty < 0) negativeStockCount++;
            else if (qty <= 2) lowStockCount++;
            if (qty > 0 && soldQty === 0) stagnantCount++;
            const itemCogs = cost > 0 ? (soldQty * cost) : (soldRev * 0.70);
            cogs += itemCogs;
            if (isCheriItem) invCogsCheri += itemCogs;
            else { invCogsMahaba += itemCogs; invSoldRevMahaba += soldRev; }
        }

        const txs = (this.getTreasuryTxs ? this.getTreasuryTxs() : []).filter(t => branch === 'all' || (t.branch || 'almahaba') === branch);
        let salesTotal = 0;
        let returnsTotal = 0;
        let expensesTotal = 0;
        let cashLiquidity = 0;
        let cheriPostCutoffNetSales = 0;
        let mahabaPostCutoffNetSales = 0;

        const mahabaHistDb = (branch === 'almahaba' || branch === 'all') ? (this.get('mahaba_monthly_analytics') || []) : [];
        const hasMahabaCutoffDb = mahabaHistDb.length > 0;
        const MAHABA_CUTOFF_DB = '2026-11-30';

        const cheriHistDb = (branch === 'cheri' || branch === 'all') ? (this.get('cheri_monthly_analytics') || []) : [];
        const hasCheriCutoffDb = cheriHistDb.length > 0;
        const CHERI_CUTOFF_DB = '2026-11-30';

        for (const t of txs) {
            const amt = parseFloat(t.amount) || 0;
            const type = t.type || '';
            const cat = t.category || '';
            const b = t.branch || 'almahaba';
            const isBeforeCutoffDb =
                (hasMahabaCutoffDb && b === 'almahaba' && (t.date || '') <= MAHABA_CUTOFF_DB) ||
                (hasCheriCutoffDb && b === 'cheri' && (t.date || '') <= CHERI_CUTOFF_DB);
            if (type === 'sales' || type === 'in' || type === 'income' || type === 'cash_in') {
                cashLiquidity += amt;
                if ((type === 'sales' || cat === 'مبيعات' || t.isSale) && !isBeforeCutoffDb) {
                    salesTotal += amt;
                    if (b === 'cheri') cheriPostCutoffNetSales += amt;
                    else mahabaPostCutoffNetSales += amt;
                }
            } else if (type === 'sales_return' || cat === 'مرتجعات' || t.isReturn) {
                cashLiquidity -= amt;
                if (!isBeforeCutoffDb) {
                    returnsTotal += amt;
                    if (b === 'cheri') cheriPostCutoffNetSales -= amt;
                    else mahabaPostCutoffNetSales -= amt;
                }
            } else {
                cashLiquidity -= amt;
                if (cat !== 'موردين' && cat !== 'سداد مورد') expensesTotal += amt;
            }
        }

        const supTxs = (this.getSupplierTxs ? this.getSupplierTxs() : []).filter(t => branch === 'all' || (t.branch || 'almahaba') === branch);
        let supDebit = 0;
        let supCredit = 0;
        let purchaseDiscountTotal = 0;
        for (const st of supTxs) {
            const amt = parseFloat(st.amount) || 0;
            const tp = String(st.type || '').toLowerCase();
            if (tp === 'purchase' || tp === 'debit' || tp === 'فاتورة شراء') {
                supDebit += amt;
                const sb = st.branch || 'almahaba';
                const isBeforeCutoffSup =
                    (hasMahabaCutoffDb && sb === 'almahaba' && (st.date || '') <= MAHABA_CUTOFF_DB) ||
                    (hasCheriCutoffDb && sb === 'cheri' && (st.date || '') <= CHERI_CUTOFF_DB);
                if (!isBeforeCutoffSup && st.discount) {
                    purchaseDiscountTotal += parseFloat(st.discount) || 0;
                }
            } else if (tp === 'payment' || tp === 'credit' || tp === 'سداد') {
                supCredit += amt;
                if (!st.historical) cashLiquidity -= amt;
            } else if (tp === 'return' || tp === 'مرتجع' || tp === 'sales_to_supplier') {
                supCredit += amt;
            }
        }
        const supplierDebt = Math.max(0, Math.round((supDebit - supCredit) * 100) / 100);

        let adjustedMahabaCogs = invCogsMahaba;
        if (hasMahabaCutoffDb) {
            salesTotal += mahabaHistDb.reduce((s, m) => s + (parseFloat(m.sales) || 0), 0);
            returnsTotal += mahabaHistDb.reduce((s, m) => s + (parseFloat(m.returns) || 0), 0);
            purchaseDiscountTotal += mahabaHistDb.reduce((s, m) => s + (parseFloat(m.purchaseDiscount) || 0), 0);
            const mahabaNetSalesTotal = mahabaHistDb.reduce((s, m) => s + (parseFloat(m.sales) || 0) - (parseFloat(m.returns) || 0), 0) + mahabaPostCutoffNetSales;
            if (invSoldRevMahaba > 0 && mahabaNetSalesTotal > invSoldRevMahaba) {
                const mahabaCostRatio = invCogsMahaba / invSoldRevMahaba;
                adjustedMahabaCogs = Math.round((invCogsMahaba + (mahabaNetSalesTotal - invSoldRevMahaba) * mahabaCostRatio) * 100) / 100;
            }
            if (branch === 'almahaba') cogs = adjustedMahabaCogs;
        }
        if (hasCheriCutoffDb) {
            salesTotal += cheriHistDb.reduce((s, m) => s + (parseFloat(m.sales) || 0), 0);
            returnsTotal += cheriHistDb.reduce((s, m) => s + (parseFloat(m.returns) || 0), 0);
            purchaseDiscountTotal += cheriHistDb.reduce((s, m) => s + (parseFloat(m.purchaseDiscount) || 0), 0);
            const cheriHistCogs = cheriHistDb.reduce((s, m) => s + (parseFloat(m.cogs) || 0), 0);
            if (cheriHistCogs > 0) {
                const cheriHistNetSales = cheriHistDb.reduce((s, m) => s + (parseFloat(m.sales) || 0) - (parseFloat(m.returns) || 0), 0);
                const cheriCostRatio = cheriHistNetSales > 0 ? (cheriHistCogs / cheriHistNetSales) : 0.6766;
                const exactCheriCogs = Math.round((cheriHistCogs + Math.max(0, cheriPostCutoffNetSales) * cheriCostRatio) * 100) / 100;
                if (branch === 'cheri') cogs = exactCheriCogs;
                else if (branch === 'all') cogs = Math.round((adjustedMahabaCogs + exactCheriCogs) * 100) / 100;
            }
        }
        purchaseDiscountTotal = Math.round(purchaseDiscountTotal * 100) / 100;
        const netSales = salesTotal - returnsTotal;
        const grossProfit = netSales - cogs;
        const totalGrossProfitWithDiscounts = grossProfit + purchaseDiscountTotal;
        const netProfit = totalGrossProfitWithDiscounts - expensesTotal;
        const potentialProfit = totalSellValue - totalStockCost;
        const netBusinessValue = totalStockCost + cashLiquidity - supplierDebt;
        const roiPercent = totalStockCost > 0 ? (netProfit / totalStockCost) * 100 : 0;

        const summaryResult = {
            itemCount: items.length,
            totalUnits,
            totalStockCost,
            totalSellValue,
            potentialProfit,
            negativeStockCount,
            lowStockCount,
            stagnantCount,
            salesTotal,
            returnsTotal,
            netSales,
            cogs,
            grossProfit,
            purchaseDiscountTotal,
            totalGrossProfitWithDiscounts,
            expensesTotal,
            netProfit,
            cashLiquidity,
            supplierDebt,
            laborRevenue,
            importRevenue,
            netBusinessValue,
            roiPercent
        };
        this._investmentSummaryCache[branch] = summaryResult;
        return summaryResult;
    }

    getGrossMarginRatio(branch = 'all') {
        const inv = this.getInvestmentSummary(branch);
        if (!inv || !inv.netSales || inv.netSales <= 0) return 0.25;
        return Math.max(0, Math.min(1, inv.grossProfit / inv.netSales));
    }
/**
     * الحصول على حجم البيانات المخزنة (بالبايت تقريبياً)
     * @returns {number} الحجم بالبايت
     */
    /**
     * تحويل جميع أرصدة وحركات الفيزا وإنستا باي وفودافون كاش إلى نقدي (كاش) لفرعي المحبة والشيري
     */
    consolidateNonCashToCash(syncToCloud = false) {
        const NON_CASH = new Set([
            'visa', 'instapay', 'insta', 'bank',
            'vf73', 'vf88', 'vodafone', 'vodafone_73', 'vodafone_88', 'vodafone_cash'
        ]);
        let trChanged = 0;
        let supChanged = 0;
        let closingsChanged = 0;

        // 1. حركات الخزنة
        const trTxs = this.get('treasury_txs') || [];
        const newTrTxs = trTxs.map(tx => {
            const pm = String(tx.paymentMethod || 'cash').toLowerCase();
            const nonCashBuckets =
                (parseFloat(tx.visa) || 0) +
                (parseFloat(tx.instapay) || 0) +
                (parseFloat(tx.vf73) || 0) +
                (parseFloat(tx.vf88) || 0) +
                (parseFloat(tx.vf) || 0);
            const hasNonCashMethod = NON_CASH.has(pm) || (pm === 'split' && nonCashBuckets !== 0);
            if (!hasNonCashMethod && nonCashBuckets === 0) return tx;

            trChanged++;
            const totalAmt = (tx.amount !== undefined && tx.amount !== null)
                ? (parseFloat(tx.amount) || 0)
                : ((parseFloat(tx.cash) || 0) + nonCashBuckets);
            const updated = {
                ...tx,
                paymentMethod: 'cash',
                cash: (tx.type === 'sales' || tx.type === 'sales_return') ? totalAmt : (tx.cash !== undefined ? totalAmt : tx.cash),
                visa: 0,
                instapay: 0,
                vf73: 0,
                vf88: 0,
                vf: 0
            };
            if (syncToCloud && this._upsertRow) this._upsertRow('treasury_txs', updated.id, updated);
            return updated;
        });
        if (trChanged > 0) this._setLocal('treasury_txs', newTrTxs);

        // 2. مدفوعات الموردين (تحويل أي دفع غير نقدي لكاش مع الحفاظ على الآجل كما هو)
        const supTxs = this.get('supplier_txs') || [];
        const newSupTxs = supTxs.map(st => {
            const pm = String(st.paymentMethod || '').toLowerCase();
            if (NON_CASH.has(pm)) {
                supChanged++;
                const updated = { ...st, paymentMethod: 'cash' };
                if (syncToCloud && this._upsertRow) this._upsertRow('supplier_txs', updated.id, updated);
                return updated;
            }
            if (pm === 'split' && st.paidMethod && NON_CASH.has(String(st.paidMethod).toLowerCase())) {
                supChanged++;
                const updated = { ...st, paidMethod: 'cash' };
                if (syncToCloud && this._upsertRow) this._upsertRow('supplier_txs', updated.id, updated);
                return updated;
            }
            return st;
        });
        if (supChanged > 0) this._setLocal('supplier_txs', newSupTxs);

        // 3. أرصدة التقفيل اليومي (cash_closings)
        const closings = this.get('cash_closings') || [];
        const newClosings = closings.map(cl => {
            const extra = (parseFloat(cl.expectedVisa) || 0) + (parseFloat(cl.expectedInstapay) || 0) + (parseFloat(cl.expectedVF) || 0);
            if (extra === 0) return cl;
            closingsChanged++;
            const updated = {
                ...cl,
                expectedCash: Math.round(((parseFloat(cl.expectedCash) || 0) + extra) * 100) / 100,
                expectedVisa: 0,
                expectedInstapay: 0,
                expectedVF: 0
            };
            if (syncToCloud && this._upsertRow) this._upsertRow('cash_closings', updated.id, updated);
            return updated;
        });
        if (closingsChanged > 0) this._setLocal('cash_closings', newClosings);

        if (trChanged > 0 || supChanged > 0 || closingsChanged > 0) {
            console.log('💵 تم تحويل جميع أرصدة وحركات الفيزا وفودافون كاش إلى نقدي:', { trChanged, supChanged, closingsChanged });
        }
        return { trChanged, supChanged, closingsChanged };
    }

    getStorageSize() {
        let size = 0;
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key.startsWith(this.PREFIX)) {
                size += key.length + (localStorage.getItem(key) || '').length;
            }
        }
        return size * 2; // UTF-16
    }
}

// ══════════════════════════════════════════════════════════════════════════════
// إنشاء نسخة عامة من قاعدة البيانات
// ══════════════════════════════════════════════════════════════════════════════
const db = new DB();
window.DB = db;


// تنظيف خصم بونص منتصف الشهر من شيت نوفمبر 2026 (البونص خارج المرتب ولا يُخصم منه)
(function fixNovPaidBonus() {
    const FLAG = 'almahaba_fix_nov_bonus_v1';
    if (localStorage.getItem(FLAG) === '1' || !window.DB) return;
    try {
        const det = window.DB.getSalaryDetails('2026-11') || {};
        let changed = false;
        Object.keys(det).forEach(empId => {
            const d = det[empId];
            if (d && Number(d.paidBonus) > 0) {
                const pb = Number(d.paidBonus) || 0;
                if ((Number(d.bonus) || 0) >= pb) d.bonus = (Number(d.bonus) || 0) - pb;
                d.paidBonus = 0;
                changed = true;
            }
        });
        if (changed) window.DB.saveSalaryDetails('2026-11', det);
        localStorage.setItem(FLAG, '1');
    } catch (e) {}
})();