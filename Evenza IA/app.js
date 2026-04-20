// Utilidades generales
document.addEventListener('DOMContentLoaded', () => {
    const root = document.documentElement;
    const pageBody = document.body;
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');

    function ensureMeta(selector, attrs) {
        let node = document.head.querySelector(selector);
        if (!node) {
            node = document.createElement('meta');
            document.head.appendChild(node);
        }
        Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
        return node;
    }

    function enhanceDocumentMetadata() {
        const title = (document.title || 'Evenza IA').trim();
        const description = (document.querySelector('meta[name="description"]')?.getAttribute('content') || 'Plataforma para gestionar eventos con Evenza IA.').trim();
        const canonical = document.querySelector('link[rel="canonical"]');
        const currentUrl = location.protocol.startsWith('http') ? new URL(location.pathname + location.search, location.origin).href : '';
        const imageUrl = location.protocol.startsWith('http') ? new URL('img/eventix_logo.svg', location.origin + '/').href : '';

        if (canonical && currentUrl) {
            const rawHref = canonical.getAttribute('href') || location.pathname;
            canonical.setAttribute('href', new URL(rawHref, location.origin + '/').href);
        }

        ensureMeta('meta[name="robots"]', { name: 'robots', content: 'index,follow' });
        ensureMeta('meta[property="og:type"]', { property: 'og:type', content: 'website' });
        ensureMeta('meta[property="og:locale"]', { property: 'og:locale', content: 'es_ES' });
        ensureMeta('meta[property="og:title"]', { property: 'og:title', content: title });
        ensureMeta('meta[property="og:description"]', { property: 'og:description', content: description });
        ensureMeta('meta[name="twitter:title"]', { name: 'twitter:title', content: title });
        ensureMeta('meta[name="twitter:description"]', { name: 'twitter:description', content: description });
        ensureMeta('meta[name="twitter:card"]', { name: 'twitter:card', content: 'summary' });

        if (currentUrl) {
            ensureMeta('meta[property="og:url"]', { property: 'og:url', content: currentUrl });
        }
        if (imageUrl) {
            ensureMeta('meta[property="og:image"]', { property: 'og:image', content: imageUrl });
            ensureMeta('meta[name="twitter:image"]', { name: 'twitter:image', content: imageUrl });
        }
    }

    function markCurrentNavLink() {
        document.querySelectorAll('.sidebar .nav-link').forEach((link) => {
            const isActive = link.classList.contains('active');
            if (isActive) {
                link.setAttribute('aria-current', 'page');
            } else {
                link.removeAttribute('aria-current');
            }
        });
    }

    function setupMobileSidebar() {
        const sidebar = document.querySelector('.sidebar');
        const menuToggle = document.getElementById('menuToggle');
        if (!sidebar || !menuToggle) return;

        let backdrop = document.querySelector('.sidebar-backdrop');
        if (!backdrop) {
            backdrop = document.createElement('button');
            backdrop.type = 'button';
            backdrop.className = 'sidebar-backdrop';
            backdrop.setAttribute('aria-label', 'Cerrar navegación');
            pageBody.appendChild(backdrop);
        }

        const syncSidebarState = () => {
            const isDesktop = window.innerWidth >= 992;
            const isOpen = !isDesktop && sidebar.classList.contains('active');
            pageBody.classList.toggle('sidebar-open', isOpen);
            menuToggle.setAttribute('aria-expanded', String(isOpen));
        };

        backdrop.addEventListener('click', () => {
            sidebar.classList.remove('active');
            syncSidebarState();
        });

        menuToggle.setAttribute('aria-controls', 'siteSidebar');
        sidebar.id = sidebar.id || 'siteSidebar';
        menuToggle.addEventListener('click', () => {
            window.setTimeout(syncSidebarState, 0);
        });

        document.addEventListener('click', (event) => {
            if (window.innerWidth >= 992 || !sidebar.classList.contains('active')) return;
            if (sidebar.contains(event.target) || menuToggle.contains(event.target)) return;
            sidebar.classList.remove('active');
            syncSidebarState();
        });

        document.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape' || window.innerWidth >= 992) return;
            if (!sidebar.classList.contains('active')) return;
            sidebar.classList.remove('active');
            syncSidebarState();
            menuToggle.focus();
        });

        sidebar.querySelectorAll('.nav-link').forEach((link) => {
            link.addEventListener('click', () => {
                if (window.innerWidth >= 992) return;
                sidebar.classList.remove('active');
                syncSidebarState();
            });
        });

        window.addEventListener('resize', syncSidebarState);
        window.setTimeout(syncSidebarState, 0);
    }

    // Controles de sesión: cambiar "Iniciar sesión" por "Cerrar sesión" y mostrar usuario
    async function setupAuthControls() {
        let username = null;
        let role = 'user';
        try {
            const res = await fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' });
            if (res.ok) { const j = await res.json(); username = j.username; role = j.role || 'user'; }
        } catch {}

        const loginLinks = Array.from(document.querySelectorAll('a[href="login.html"]'));
        const authState = username ? { username, role } : null;
        window.EventixCurrentUser = authState;
        if (username) {
            loginLinks.forEach((a) => {
                a.innerHTML = a.querySelector('i')
                    ? '<i class="bi bi-box-arrow-right"></i> Cerrar sesión'
                    : 'Cerrar sesión';
                a.setAttribute('role', 'button');
                a.href = '#';
                a.addEventListener('click', async (e) => {
                    e.preventDefault();
                    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }); } catch {}
                    window.location.href = 'index.html';
                });
                // Mostrar usuario al lado si hay espacio en la navbar
                const userBadge = document.createElement('span');
                userBadge.className = 'small fw-semibold text-muted ms-2 d-none d-md-inline';
                userBadge.textContent = `Hola, ${username}`;
                // Insertar después del botón/enlace
                a.parentElement?.insertBefore(userBadge, a.nextSibling);
            });
        }
        return authState;
    }

    const authReady = setupAuthControls();

    function getLoginNextParam() {
        const file = (location.pathname || '').split('/').pop() || 'index.html';
        const query = location.search || '';
        return `/${file}${query}`;
    }
    function redirectToLogin() {
        const next = getLoginNextParam();
        window.location.href = `login.html?next=${encodeURIComponent(next)}`;
    }

    async function requestJson(url, options = {}) {
        const response = await fetch(url, options);
        const isJson = (response.headers.get('content-type') || '').includes('application/json');
        const data = isJson ? await response.json() : null;
        if (!response.ok) {
            const error = new Error(data?.message || `HTTP ${response.status}`);
            error.status = response.status;
            throw error;
        }
        return data;
    }

    function jsonGet(key, fallback) {
        try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
    }
    function jsonSet(key, value) {
        localStorage.setItem(key, JSON.stringify(value));
    }
    function randomId() {
        try {
            if (crypto?.randomUUID) return crypto.randomUUID();
        } catch {}
        return `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    }

    const plansClient = (() => {
        let mode = 'unknown';

        function storageKey() {
            const username = window.EventixCurrentUser?.username;
            return `evenza_plans_v1_${username || 'guest'}`;
        }

        function localList() {
            const list = jsonGet(storageKey(), []);
            return Array.isArray(list) ? list : [];
        }

        function localGet(id) {
            const plan = localList().find((p) => p?.id === id);
            if (!plan) {
                const error = new Error('Plan no encontrado');
                error.status = 404;
                throw error;
            }
            return plan;
        }

        function localSave({ id, name, event_name, payload }) {
            const now = Date.now();
            const plans = localList();
            const nextId = id || randomId();
            const idx = plans.findIndex((p) => p?.id === nextId);
            const nextPlan = {
                id: nextId,
                name: name || event_name || 'Plan sin nombre',
                event_name: event_name || name || 'Plan sin nombre',
                payload,
                created_at: idx >= 0 ? (plans[idx].created_at || now) : now,
                updated_at: now
            };
            if (idx >= 0) plans[idx] = nextPlan;
            else plans.unshift(nextPlan);
            jsonSet(storageKey(), plans);
            return nextPlan;
        }

        function localRemove(id) {
            const plans = localList().filter((p) => p?.id !== id);
            jsonSet(storageKey(), plans);
            return true;
        }

        async function list() {
            if (mode !== 'local') {
                try {
                    const res = await requestJson('/api/plans', { credentials: 'same-origin', cache: 'no-store' });
                    mode = 'api';
                    return Array.isArray(res) ? res : (res ? [res] : []);
                } catch (err) {
                    if (err?.status === 401) {
                        mode = 'api';
                        throw err;
                    }
                    mode = 'local';
                }
            }
            return localList();
        }

        async function get(id) {
            if (mode !== 'local') {
                try {
                    const res = await requestJson(`/api/plans/${encodeURIComponent(id)}`, { credentials: 'same-origin', cache: 'no-store' });
                    mode = 'api';
                    return res;
                } catch (err) {
                    if (err?.status === 401) {
                        mode = 'api';
                        throw err;
                    }
                    mode = 'local';
                }
            }
            return localGet(id);
        }

        async function save({ id, name, event_name, payload }) {
            if (mode !== 'local') {
                try {
                    const res = await requestJson('/api/plans', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id, name, event_name, payload })
                    });
                    mode = 'api';
                    return res;
                } catch (err) {
                    if (err?.status === 401) {
                        mode = 'api';
                        throw err;
                    }
                    mode = 'local';
                }
            }
            return localSave({ id, name, event_name, payload });
        }

        async function remove(id) {
            if (mode !== 'local') {
                try {
                    await requestJson(`/api/plans/${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'same-origin' });
                    mode = 'api';
                    return true;
                } catch (err) {
                    if (err?.status === 401) {
                        mode = 'api';
                        throw err;
                    }
                    mode = 'local';
                }
            }
            return localRemove(id);
        }

        function getMode() {
            return mode;
        }

        return { list, get, save, remove, getMode };
    })();

    // Rellenar año en footer si existe
    const yearSpan = document.getElementById('year');
    if (yearSpan) {
        yearSpan.textContent = new Date().getFullYear();
    }

    // Modo oscuro/claro
    const themeToggle = document.getElementById('themeToggle');
    const renderThemeToggle = (theme) => {
        if (!themeToggle) return;
        const nextMode = theme === 'dark' ? 'claro' : 'oscuro';
        const icon = theme === 'dark' ? 'bi-sun-fill' : 'bi-moon-stars';
        themeToggle.setAttribute('aria-pressed', String(theme === 'dark'));
        themeToggle.setAttribute('aria-label', `Cambiar a modo ${nextMode}`);
        themeToggle.setAttribute('title', `Cambiar a modo ${nextMode}`);
        themeToggle.innerHTML = `<i class="bi ${icon}" aria-hidden="true"></i><span>Modo ${nextMode}</span>`;
    };
    const syncThemeColor = (theme) => {
        if (themeColorMeta) {
            themeColorMeta.setAttribute('content', theme === 'dark' ? '#022c22' : '#f97316');
        }
        root.style.colorScheme = theme;
    };
    const setTheme = (theme) => {
        const t = theme === 'dark' ? 'dark' : 'light';
        root.setAttribute('data-theme', t);
        localStorage.setItem('theme', t);
        renderThemeToggle(t);
        syncThemeColor(t);
    };

    const storedTheme = localStorage.getItem('theme') || 'light';
    setTheme(storedTheme);

    if (themeToggle) {
        themeToggle.addEventListener('click', () => {
            const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
            setTheme(next);
        });
    }

    enhanceDocumentMetadata();
    markCurrentNavLink();
    setupMobileSidebar();

    // ====== Métricas dinámicas (solo en index.html) ======
    const ventasEl = document.getElementById('metric-ventas');
    const asistenciaEl = document.getElementById('metric-asistencia');
    const interaccionEl = document.getElementById('metric-interaccion');
    const toggleAuto = document.getElementById('toggleAutoMetrics');
    const refreshBtn = document.getElementById('refreshMetricsBtn');
    const lastUpdateEl = document.getElementById('lastUpdate');

    let metricsIntervalId = null;

    function fmtDate(d) {
        return d.toLocaleString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }

    function animateChange(el, direction) {
        if (!el) return;
        const cls = direction >= 0 ? 'metric-change-up' : 'metric-change-down';
        el.classList.add(cls);
        setTimeout(() => el.classList.remove(cls), 600);
    }

    function clamp(n, min, max) {
        return Math.max(min, Math.min(max, n));
    }

    function normalizeStr(value) {
        return (value ?? '')
            .toString()
            .trim()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase();
    }

    function updateMetricsOnce() {
        if (!ventasEl || !asistenciaEl || !interaccionEl) return;

        const ventasActual = parseInt(ventasEl.textContent.replace(/\D/g, ''), 10) || 1200;
        const asistenciaActual = parseInt(asistenciaEl.textContent.replace(/\D/g, ''), 10) || 85;
        const interaccionActual = parseInt(interaccionEl.textContent.replace(/\D/g, ''), 10) || 300;

        // Simulación: pequeñas variaciones naturales
        const deltaVentas = Math.round((Math.random() - 0.3) * 30); // tendencia ligeramente al alza
        const deltaAsistencia = Math.round((Math.random() - 0.5) * 4); // +/- 2-3 puntos
        const deltaInteraccion = Math.round((Math.random() - 0.45) * 40); // tendencia al alza moderada

        const nuevaVentas = clamp(ventasActual + deltaVentas, 0, 100000);
        const nuevaAsistencia = clamp(asistenciaActual + deltaAsistencia, 0, 100);
        const nuevaInteraccion = clamp(interaccionActual + deltaInteraccion, 0, 100000);

        if (nuevaVentas !== ventasActual) {
            ventasEl.textContent = nuevaVentas.toLocaleString('es-ES');
            animateChange(ventasEl, nuevaVentas - ventasActual);
        }
        if (nuevaAsistencia !== asistenciaActual) {
            asistenciaEl.textContent = `${nuevaAsistencia}%`;
            animateChange(asistenciaEl, nuevaAsistencia - asistenciaActual);
        }
        if (nuevaInteraccion !== interaccionActual) {
            interaccionEl.textContent = nuevaInteraccion.toLocaleString('es-ES');
            animateChange(interaccionEl, nuevaInteraccion - interaccionActual);
        }

        if (lastUpdateEl) {
            lastUpdateEl.textContent = `Última actualización: ${fmtDate(new Date())}`;
        }
    }

    function startAutoMetrics() {
        if (metricsIntervalId) return;
        metricsIntervalId = setInterval(updateMetricsOnce, 10000); // cada 10s
        localStorage.setItem('metrics_auto', '1');
    }
    function stopAutoMetrics() {
        if (!metricsIntervalId) return;
        clearInterval(metricsIntervalId);
        metricsIntervalId = null;
        localStorage.setItem('metrics_auto', '0');
    }

    // Inicializar si estamos en el dashboard
    if (ventasEl && asistenciaEl && interaccionEl) {
        // Estado inicial desde localStorage
        const autoOn = localStorage.getItem('metrics_auto') !== '0';
        if (toggleAuto) toggleAuto.checked = autoOn;
        if (autoOn) startAutoMetrics(); else stopAutoMetrics();

        // Handlers
        if (toggleAuto) {
            toggleAuto.addEventListener('change', () => {
                if (toggleAuto.checked) startAutoMetrics(); else stopAutoMetrics();
            });
        }
        if (refreshBtn) {
            refreshBtn.addEventListener('click', () => updateMetricsOnce());
        }

        // Primera actualización para mostrar marca temporal
        updateMetricsOnce();
    }

    // ====== Lógica de Planificación (solo en planificacion.html) ======
    const planRoot = document.getElementById('plan-root');
    const vendorsRoot = document.getElementById('vendorForm');
    if (planRoot || vendorsRoot) {
        // Helpers de almacenamiento
        const store = {
            get: (k, d) => {
                try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; }
            },
            set: (k, v) => localStorage.setItem(k, JSON.stringify(v))
        };
        const savedPlanNameInput = document.getElementById('savedPlanName');
        const savedPlanSelect = document.getElementById('savedPlanSelect');
        const savePlanBtn = document.getElementById('savePlanBtn');
        const savePlanAsBtn = document.getElementById('savePlanAsBtn');
        const loadPlanBtn = document.getElementById('loadPlanBtn');
        const newPlanBtn = document.getElementById('newPlanBtn');
        const deletePlanBtn = document.getElementById('deletePlanBtn');
        const planSaveMsg = document.getElementById('planSaveMsg');
        const planAccountHint = document.getElementById('planAccountHint');
        let currentPlanId = null;
        let savedPlans = [];
        let wizardStepBadge = null;
        let wizardProgressBar = null;
        let wizardHint = null;
        let wizardPrevBtn = null;
        let wizardNextBtn = null;
        let wizardStepTabs = [];
        let wizardStepSections = [];
        let wizardStep = 1;
        let checklistItems = [];
        let checklistProgress = null;

        // Presupuesto
        const budgetForm = document.getElementById('budgetForm');
        const budgetTable = document.getElementById('budgetTable');
        const budgetTotalEl = document.getElementById('budgetTotal');
        let budgetItems = store.get('plan_budget_items', []);

        function renderBudget() {
            store.set('plan_budget_items', budgetItems);
            const total = (budgetItems || []).reduce((acc, it) => acc + (Number(it?.cost) || 0), 0);
            if (budgetTotalEl) {
                budgetTotalEl.textContent = `€${total.toLocaleString('es-ES', { minimumFractionDigits: 2 })}`;
            }
            if (budgetTable) {
                budgetTable.innerHTML = '';
                (budgetItems || []).forEach((it, idx) => {
                    const tr = document.createElement('tr');
                    tr.innerHTML = `<td>${it.concept}</td><td><span class="badge bg-secondary">${it.category}</span></td><td class="text-end">€${Number(it.cost).toLocaleString('es-ES', {minimumFractionDigits:2})}</td><td class="text-end"><button class="btn btn-sm btn-outline-danger" data-del="${idx}">Eliminar</button></td>`;
                    budgetTable.appendChild(tr);
                });
            }
            updateVisibleKPIs();
            refreshWizardUI();
        }
        if (budgetForm) {
            budgetForm.addEventListener('submit', (e) => {
                e.preventDefault();
                const concept = document.getElementById('budgetConcept').value.trim();
                const category = document.getElementById('budgetCategory').value;
                const cost = parseFloat(document.getElementById('budgetCost').value);
                if (!concept || isNaN(cost)) return;
                budgetItems.push({ concept, category, cost });
                budgetForm.reset();
                renderBudget();
            });
            if (budgetTable) {
                budgetTable.addEventListener('click', (e) => {
                    const btn = e.target.closest('[data-del]');
                    if (btn) {
                        const idx = Number(btn.getAttribute('data-del'));
                        budgetItems.splice(idx, 1);
                        renderBudget();
                    }
                });
            }
        }
        renderBudget();

        // Exportaciones (Presupuesto y Proveedores)
        function downloadFile(filename, content, mime) {
            const blob = new Blob([content], { type: mime || 'text/plain' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }
        function toCsv(rows, headers) {
            const esc = (v) => {
                const s = String(v ?? '');
                const needs = /[",\n]/.test(s);
                return needs ? '"' + s.replace(/"/g, '""') + '"' : s;
            };
            const head = headers.join(',');
            const body = rows.map(r => headers.map(h => esc(r[h])).join(',')).join('\n');
            return head + '\n' + body + '\n';
        }
        const budgetExportCsvBtn = document.getElementById('budgetExportCsvBtn');
        const budgetExportJsonBtn = document.getElementById('budgetExportJsonBtn');
        if (budgetExportCsvBtn) {
            budgetExportCsvBtn.addEventListener('click', () => {
                const items = store.get('plan_budget_items', []);
                const csv = toCsv(items.map(it => ({ Concepto: it.concept, Categoría: it.category, Costo: it.cost })), ['Concepto','Categoría','Costo']);
                downloadFile('presupuesto_evento.csv', csv, 'text/csv;charset=utf-8');
            });
        }
        if (budgetExportJsonBtn) {
            budgetExportJsonBtn.addEventListener('click', () => {
                const items = store.get('plan_budget_items', []);
                downloadFile('presupuesto_evento.json', JSON.stringify(items, null, 2), 'application/json');
            });
        }

        // Proveedores (Actualizado)
        const vendorForm = document.getElementById('vendorForm');
        const vendorList = document.getElementById('vendorList');
        let vendors = store.get('plan_vendors', []);
        const vendorSearchInput = document.getElementById('vendorSearchInput'); // ID updated in HTML
        const vendorFilterCategory = document.getElementById('vendorFilterCategory'); // ID updated in HTML

        function updateVendorStats() {
            const total = vendors.length;
            const hired = vendors.filter(v => v.status === 'Contratado').length;
            const totalCost = vendors.reduce((sum, v) => sum + (parseFloat(v.cost) || 0), 0);
            
            if(document.getElementById('totalVendors')) document.getElementById('totalVendors').textContent = total;
            if(document.getElementById('hiredVendors')) document.getElementById('hiredVendors').textContent = hired;
            if(document.getElementById('totalVendorCost')) document.getElementById('totalVendorCost').textContent = `€${totalCost.toLocaleString('es-ES', {minimumFractionDigits: 2})}`;
        }

        function getFilteredVendorView() {
            const q = vendorSearchInput ? normalizeStr(vendorSearchInput.value) : '';
            const cat = vendorFilterCategory ? vendorFilterCategory.value : '';
            
            let filtered = vendors.map((v, idx) => ({ v, idx }));
            
            if (q) {
                filtered = filtered.filter(({ v }) => {
                    const name = normalizeStr(v.name);
                    const contact = normalizeStr(v.contact || '');
                    return name.includes(q) || contact.includes(q);
                });
            }
            if (cat) {
                filtered = filtered.filter(({ v }) => normalizeStr(v.category) === normalizeStr(cat));
            }
            // Default sort by name
            filtered.sort((a, b) => a.v.name.localeCompare(b.v.name, 'es'));
            
            return filtered;
        }

        function renderVendors() {
            if (!vendorList) {
                // Save anyway in case modified elsewhere
                store.set('plan_vendors', vendors);
                return;
            }
            vendorList.innerHTML = '';
            const view = getFilteredVendorView();
            
            if (view.length === 0) {
                document.getElementById('noVendorsMsg')?.classList.remove('d-none');
            } else {
                document.getElementById('noVendorsMsg')?.classList.add('d-none');
                
                view.forEach(({ v, idx }) => {
                    const tr = document.createElement('tr');
                    
                    // Status badge logic
                    let statusClass = 'bg-secondary text-secondary';
                    const st = (v.status || 'Pendiente');
                    if (st === 'Contratado') statusClass = 'bg-success text-success';
                    else if (st === 'Contactado') statusClass = 'bg-info text-info';
                    else if (st === 'Presupuestado') statusClass = 'bg-warning text-warning';
                    else if (st === 'Descartado') statusClass = 'bg-danger text-danger';
                    else if (st === 'Pendiente') statusClass = 'bg-secondary text-secondary';

                    tr.innerHTML = `
                        <td>
                            <div class="fw-medium">${v.name}</div>
                            <div class="text-muted small">${v.contact || '-'}</div>
                        </td>
                        <td><span class="badge bg-light text-dark border">${v.category}</span></td>
                        <td><span class="badge ${statusClass} bg-opacity-10 border border-opacity-25">${st}</span></td>
                        <td>${v.cost ? '€' + parseFloat(v.cost).toLocaleString('es-ES', {minimumFractionDigits: 2}) : '-'}</td>
                        <td class="text-end">
                            <button class="btn btn-sm btn-icon btn-ghost-danger delete-vendor-btn" data-index="${idx}" title="Eliminar">
                                <i class="bi bi-trash"></i>
                            </button>
                        </td>
                    `;
                    vendorList.appendChild(tr);
                });

                document.querySelectorAll('.delete-vendor-btn').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        const idx = parseInt(e.target.closest('button').dataset.index);
                        if(confirm('¿Eliminar proveedor?')) {
                            vendors.splice(idx, 1);
                            renderVendors();
                        }
                    });
                });
            }
            store.set('plan_vendors', vendors);
            updateVendorStats();
        }

        if (vendorForm) {
            vendorForm.addEventListener('submit', (e) => {
                e.preventDefault();
                const name = document.getElementById('vendorName').value.trim();
                if (!name) return;
                
                vendors.push({ 
                    name, 
                    category: document.getElementById('vendorCategory').value, 
                    contact: document.getElementById('vendorContact').value.trim(),
                    status: document.getElementById('vendorStatus').value,
                    cost: parseFloat(document.getElementById('vendorCost').value) || 0
                });
                
                vendorForm.reset();
                document.getElementById('vendorStatus').value = 'Pendiente'; // Reset select default
                renderVendors();
            });

            if (vendorSearchInput) vendorSearchInput.addEventListener('input', renderVendors);
            if (vendorFilterCategory) vendorFilterCategory.addEventListener('change', renderVendors);
            
            const vendorsExportCsvBtn = document.getElementById('vendorsExportCsvBtn');
            if (vendorsExportCsvBtn) {
                vendorsExportCsvBtn.addEventListener('click', () => {
                    const list = store.get('plan_vendors', []);
                    const csv = toCsv(list.map(v => ({ 
                        Nombre: v.name, 
                        Categoría: v.category, 
                        Contacto: v.contact || '',
                        Estado: v.status || 'Pendiente',
                        Coste: v.cost || 0
                    })), ['Nombre','Categoría','Contacto','Estado','Coste']);
                    downloadFile('proveedores_evento.csv', csv, 'text/csv;charset=utf-8');
                });
            }
        }
        renderVendors();
        if(document.getElementById('totalVendors')) updateVendorStats();


        // Sugerencias de nombres de empresas para el datalist (input vendorName)
        const vendorNameSuggestionsEl = document.getElementById('vendorNameSuggestions');
        function populateVendorNameSuggestions() {
            if (!vendorNameSuggestionsEl) return;
            const defaultVendorSuggestions = [
                // Decoración
                'DecorArte','Ambient Event','Señalética Pro','Studio Deco','AmbientArt',
                // Catering
                'CaterPlus','Sabores Urbanos','Mesa & Vino','GastroPro','Delicias Express',
                // Audiovisual
                'AVMax','Luz&Sonido','PantallasPro','AV Master','Sound&Light Co.',
                // Seguridad
                'SafeEvent','Guardianes SL','Vallas Rápidas','SecureEvent','Protec Guard',
                // Transporte
                'LogiMove','Transporte360','Carga Express','MoveIt Logistics',
                // Otros
                'PermiGest','CityLicencias','ImprevistosCo','Barra & Mixology','Acceso Fácil'
            ];
            const uniques = Array.from(new Set(defaultVendorSuggestions));
            vendorNameSuggestionsEl.innerHTML = uniques.map(n => `<option value="${n}"></option>`).join('');
        }
        populateVendorNameSuggestions();

        // Personal
        const staffForm = document.getElementById('staffForm');
        const staffList = document.getElementById('staffList');
        const staffTotalEl = document.getElementById('staffTotal');
        const staffHiredTotalEl = document.getElementById('staffHiredTotal');
        const staffHiredCostEl = document.getElementById('staffHiredCost');
        const hireSelectedStaffBtn = document.getElementById('hireSelectedStaffBtn');
        const hireAllStaffBtn = document.getElementById('hireAllStaffBtn');
        const unhireSelectedStaffBtn = document.getElementById('unhireSelectedStaffBtn');
        let staff = store.get('plan_staff', []);

        function minutesFromTime(timeStr) {
            const parts = String(timeStr || '').split(':');
            const h = Number(parts[0] || 0);
            const m = Number(parts[1] || 0);
            if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
            return (h * 60) + m;
        }

        function computeShiftHours(start, end) {
            const s = minutesFromTime(start);
            let e = minutesFromTime(end);
            if (e <= s) e += 24 * 60;
            const mins = Math.max(0, e - s);
            return Math.round((mins / 60) * 100) / 100;
        }

        function defaultRateByRole(role) {
            const r = normalizeStr(role);
            if (r.includes('seguridad')) return 18;
            if (r.includes('tecnico') || r.includes('técnico') || r.includes('av')) return 22;
            if (r.includes('paramed') || r.includes('médico') || r.includes('enfermer')) return 28;
            if (r.includes('host') || r.includes('azaf') || r.includes('registro')) return 16;
            if (r.includes('limpieza')) return 14;
            if (r.includes('coordin')) return 24;
            return 15;
        }

        function formatStaffCurrency(value) {
            return `€${Number(value || 0).toLocaleString('es-ES', { minimumFractionDigits: 2 })}`;
        }

        function computeStaffCost(staffItem) {
            const hours = computeShiftHours(staffItem?.start, staffItem?.end);
            const rate = Number(staffItem?.rate || 0);
            return Math.round((hours * rate) * 100) / 100;
        }

        function getSelectedStaffIndices() {
            if (!staffList) return [];
            return Array.from(staffList.querySelectorAll('input.staff-select:checked'))
                .map((el) => Number(el.getAttribute('data-idx')))
                .filter((n) => Number.isFinite(n) && n >= 0);
        }

        function renderStaff() {
            store.set('plan_staff', staff);
            if (staffList) {
                staffList.innerHTML = '';
                staff.forEach((s, idx) => {
                    const status = s.status === 'Contratado' ? 'Contratado' : 'Pendiente';
                    const rate = Number.isFinite(Number(s.rate)) ? Number(s.rate) : defaultRateByRole(s.role);
                    const hours = computeShiftHours(s.start, s.end);
                    const cost = Math.round((hours * rate) * 100) / 100;
                    const li = document.createElement('li');
                    li.className = 'list-group-item d-flex justify-content-between align-items-start gap-2';
                    li.innerHTML = `
                        <div class="d-flex align-items-start gap-2">
                            <input class="form-check-input staff-select mt-1" type="checkbox" data-idx="${idx}" aria-label="Seleccionar personal" />
                            <div>
                                <div class="fw-medium">${s.name} <span class="text-muted">· ${s.role}</span></div>
                                <div class="text-muted small">Horario: ${s.start}–${s.end} · ${hours} h · ${formatStaffCurrency(cost)}</div>
                            </div>
                        </div>
                        <div class="d-flex align-items-center gap-2">
                            <select class="form-select form-select-sm" data-field="status" data-idx="${idx}" aria-label="Estado de contratación">
                                <option value="Pendiente" ${status === 'Pendiente' ? 'selected' : ''}>Pendiente</option>
                                <option value="Contratado" ${status === 'Contratado' ? 'selected' : ''}>Contratado</option>
                            </select>
                            <input class="form-control form-control-sm" type="number" min="0" step="0.01" data-field="rate" data-idx="${idx}" value="${rate}" aria-label="Tarifa por hora" />
                            <button class="btn btn-sm btn-outline-danger" data-del-s="${idx}">Eliminar</button>
                        </div>
                    `;
                    staffList.appendChild(li);
                });
            }
            if (staffTotalEl) staffTotalEl.textContent = staff.length;
            const hired = (staff || []).filter((s) => s?.status === 'Contratado');
            const hiredCost = hired.reduce((acc, s) => acc + computeStaffCost(s), 0);
            if (staffHiredTotalEl) staffHiredTotalEl.textContent = String(hired.length);
            if (staffHiredCostEl) staffHiredCostEl.textContent = formatStaffCurrency(hiredCost);
            updateVisibleKPIs();
            refreshWizardUI();
        }
        if (staffForm) {
            staffForm.addEventListener('submit', (e) => {
                e.preventDefault();
                const name = document.getElementById('staffName').value.trim();
                const role = document.getElementById('staffRole').value.trim();
                const start = document.getElementById('staffStart').value;
                const end = document.getElementById('staffEnd').value;
                if (!name || !role || !start || !end) return;
                staff.push({ name, role, start, end, status: 'Pendiente', rate: defaultRateByRole(role) });
                staffForm.reset();
                renderStaff();
            });
            if (staffList) {
                staffList.addEventListener('click', (e) => {
                    const btn = e.target.closest('[data-del-s]');
                    if (btn) {
                        const idx = Number(btn.getAttribute('data-del-s'));
                        staff.splice(idx, 1);
                        renderStaff();
                    }
                });
                const updateFromField = (target) => {
                    const idx = Number(target.getAttribute('data-idx'));
                    const field = target.getAttribute('data-field');
                    if (!Number.isFinite(idx) || idx < 0 || idx >= staff.length || !field) return;
                    if (field === 'status') staff[idx].status = target.value === 'Contratado' ? 'Contratado' : 'Pendiente';
                    if (field === 'rate') staff[idx].rate = Number(target.value || 0);
                    store.set('plan_staff', staff);
                    renderStaff();
                };
                staffList.addEventListener('change', (e) => {
                    const target = e.target.closest('[data-field]');
                    if (!target) return;
                    updateFromField(target);
                });
                staffList.addEventListener('input', (e) => {
                    const target = e.target.closest('[data-field="rate"]');
                    if (!target) return;
                    updateFromField(target);
                });
            }
        }
        if (hireSelectedStaffBtn) {
            hireSelectedStaffBtn.addEventListener('click', () => {
                const indices = getSelectedStaffIndices();
                if (!indices.length) {
                    showPlanMessage('Selecciona al menos una persona para contratar.', 'warning');
                    return;
                }
                indices.forEach((idx) => { if (staff[idx]) staff[idx].status = 'Contratado'; });
                renderStaff();
                showPlanMessage('Personal contratado.', 'success');
            });
        }
        if (hireAllStaffBtn) {
            hireAllStaffBtn.addEventListener('click', () => {
                if (!staff.length) {
                    showPlanMessage('No hay personal asignado todavía.', 'warning');
                    return;
                }
                staff.forEach((s) => { s.status = 'Contratado'; });
                renderStaff();
                showPlanMessage('Todo el personal marcado como contratado.', 'success');
            });
        }
        if (unhireSelectedStaffBtn) {
            unhireSelectedStaffBtn.addEventListener('click', () => {
                const indices = getSelectedStaffIndices();
                if (!indices.length) {
                    showPlanMessage('Selecciona al menos una persona.', 'warning');
                    return;
                }
                indices.forEach((idx) => { if (staff[idx]) staff[idx].status = 'Pendiente'; });
                renderStaff();
                showPlanMessage('Estado actualizado.', 'info');
            });
        }
        renderStaff();

        // Decoración y tema (preview simple)
        const themeNameEl = document.getElementById('themeName');
        const themePrimaryEl = document.getElementById('themePrimary');
        const themeAccentEl = document.getElementById('themeAccent');
        const applyThemeBtn = document.getElementById('applyThemeBtn');
        const themeBadgePrimary = document.getElementById('themeBadgePrimary');
        const themeBadgeAccent = document.getElementById('themeBadgeAccent');
        const themeLabel = document.getElementById('themeLabel');
        let theme = store.get('plan_theme', { name: '', primary: '#f97316', accent: '#22c55e' });
        function renderTheme() {
            store.set('plan_theme', theme);
            if (!themeBadgePrimary || !themeBadgeAccent || !themeLabel) return;
            themeBadgePrimary.style.backgroundColor = theme.primary;
            themeBadgeAccent.style.backgroundColor = theme.accent;
            themeLabel.textContent = `Tema: ${theme.name || '—'}`;
        }
        if (applyThemeBtn) {
            applyThemeBtn.addEventListener('click', (e) => {
                e.preventDefault();
                theme = {
                    name: (themeNameEl.value || '').trim(),
                    primary: themePrimaryEl.value || '#f97316',
                    accent: themeAccentEl.value || '#22c55e'
                };
                renderTheme();
            });
        }
        renderTheme();

        // Agenda / Timeline
        const agendaForm = document.getElementById('agendaForm');
        const agendaList = document.getElementById('agendaList');
        let agenda = store.get('plan_timeline', []);
        function renderAgenda() {
            store.set('plan_timeline', agenda);
            if (!agendaList) {
                updateVisibleKPIs();
                refreshWizardUI();
                return;
            }
            agendaList.innerHTML = '';
            agenda.sort((a,b) => a.time.localeCompare(b.time));
            agenda.forEach((a, idx) => {
                const li = document.createElement('li');
                li.className = 'list-group-item d-flex justify-content-between align-items-center';
                li.innerHTML = `<div><span class="badge bg-primary me-2">${a.time}</span>${a.desc}</div><button class="btn btn-sm btn-outline-danger" data-del-a="${idx}">Eliminar</button>`;
                agendaList.appendChild(li);
            });
            updateVisibleKPIs();
            refreshWizardUI();
        }
        if (agendaForm) {
            agendaForm.addEventListener('submit', (e) => {
                e.preventDefault();
                const time = document.getElementById('agendaTime').value;
                const desc = document.getElementById('agendaDesc').value.trim();
                if (!time || !desc) return;
                agenda.push({ time, desc });
                agendaForm.reset();
                renderAgenda();
            });
            agendaList.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-del-a]');
                if (btn) {
                    const idx = Number(btn.getAttribute('data-del-a'));
                    agenda.splice(idx, 1);
                    renderAgenda();
                }
            });
        }
        renderAgenda();

        // ====== Permisos y Licencias ======
        const licensesTable = document.querySelector('#licensesTable tbody');
        let licenses = store.get('plan_licenses', []);
        const exportLicensesBtn = document.getElementById('exportLicensesBtn');
        const licensesThead = document.querySelector('#licensesTable thead');
        const licenseTips = {
            'Permiso de ocupación de vía pública': 'Autorización municipal para ocupar calles/espacios públicos.',
            'Permiso de ruidos/sonido': 'Permiso para superar niveles de ruido establecidos temporalmente.',
            'Licencia de montaje de carpas/estructuras': 'Autorización de montaje y seguridad de estructuras temporales.',
            'Licencia de venta/servicio de bebidas alcohólicas': 'Autorización para servir alcohol según normativa local.',
            'Permiso sanitario de manipulación de alimentos/bebidas': 'Requisitos sanitarios para ofrecer comida/bebidas.',
            'Permiso de comida ambulante (food trucks)': 'Permiso municipal para operar camiones de comida.',
            'Plan de residuos y limpieza': 'Plan de gestión de residuos y limpieza tras el evento.',
            'Autorización/contrato de baños portátiles': 'Autorización y contrato para instalación de sanitarios.',
            'Seguro de responsabilidad civil': 'Cobertura de daños a terceros durante el evento.',
            'Plan de autoprotección / seguridad': 'Documento de medidas y recursos ante emergencias.',
            'Derechos de autor (SGAE/u otros)': 'Liquidación de derechos de autor por música en el evento.',
            'Permisos de imagen y cesión de derechos (streaming)': 'Consentimiento de imagen y derechos para emisión online.',
            'Permiso de uso de drones': 'Autorización de vuelo y seguros para drones.',
            'Permiso de instalación de stands/merchandising': 'Autorización para instalar y vender merchandising.',
            'Compromiso de sostenibilidad/reciclaje': 'Acreditación de prácticas sostenibles y de reciclaje.'
        };
        let licSort = { key: null, dir: 'asc' };
        function daysUntilDeadline(dateStr) {
            if (!dateStr) return Infinity;
            const today = new Date(); today.setHours(0,0,0,0);
            const d = new Date(dateStr + 'T00:00:00');
            if (Number.isNaN(d.getTime())) return Infinity;
            const diffMs = d.getTime() - today.getTime();
            return Math.floor(diffMs / (1000*60*60*24));
        }
        function computeDeadline(dateStr, daysBefore = 15) {
            if (!dateStr) return '';
            const d = new Date(dateStr + 'T00:00:00');
            if (Number.isNaN(d.getTime())) return '';
            d.setDate(d.getDate() - daysBefore);
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return `${y}-${m}-${day}`;
        }
        function estimateCost(base, budget, factor) {
            return Math.round((base + (budget * factor)) * 100) / 100;
        }
        function generateLicenses(type, flags, attendees, budget, dateStr) {
            const items = [];
            const push = (name, base, factor, days, notes='') => {
                items.push({ name, status: 'pendiente', responsible: 'Producción', deadline: computeDeadline(dateStr, days), cost: estimateCost(base, budget, factor), notes });
            };
            if (flags.exterior) {
                push('Permiso de ocupación de vía pública', 200, 0.01, 30);
                push('Permiso de ruidos/sonido', 100, 0.005, 20);
            }
            if (flags.carpas || flags.lluvia || flags.exterior) {
                push('Licencia de montaje de carpas/estructuras', 150, 0.008, 25);
            }
            if (flags.alcohol) {
                push('Licencia de venta/servicio de bebidas alcohólicas', 300, 0.01, 30);
                push('Permiso sanitario de manipulación de alimentos/bebidas', 200, 0.006, 20);
            }
            if (flags.foodtrucks) {
                push('Permiso de comida ambulante (food trucks)', 180, 0.006, 25);
                push('Plan de residuos y limpieza', 80, 0.003, 20);
            }
            if (flags.sanitarios) {
                push('Autorización/contrato de baños portátiles', 120, 0.003, 20);
            }
            if (flags.seguro || attendees > 200) {
                push('Seguro de responsabilidad civil', 250, 0.004, 25);
            }
            if (attendees > 500) {
                push('Plan de autoprotección / seguridad', 200, 0.005, 25);
            }
            if (flags.dj || flags.live) {
                push('Derechos de autor (SGAE/u otros)', 250, 0.007, 20);
            }
            if (flags.streaming) {
                push('Permisos de imagen y cesión de derechos (streaming)', 50, 0.002, 15);
            }
            if (flags.drones) {
                push('Permiso de uso de drones', 100, 0.004, 20);
            }
            if (flags.merch) {
                push('Permiso de instalación de stands/merchandising', 150, 0.004, 20);
            }
            if (flags.eco) {
                push('Compromiso de sostenibilidad/reciclaje', 50, 0.002, 15);
            }
            return items;
        }
        function renderLicenses() {
            if (!licensesTable) return;
            licensesTable.innerHTML = '';
            // Ordenación si procede
            if (licSort.key) {
                const key = licSort.key; const dir = licSort.dir === 'asc' ? 1 : -1;
                licenses.sort((a,b) => {
                    let va = a[key]; let vb = b[key];
                    if (key === 'cost') { va = Number(va||0); vb = Number(vb||0); }
                    if (key === 'deadline') {
                        const da = new Date((va||'') + 'T00:00:00').getTime();
                        const db = new Date((vb||'') + 'T00:00:00').getTime();
                        return (da - db) * dir;
                    }
                    va = (va ?? '').toString().toLowerCase();
                    vb = (vb ?? '').toString().toLowerCase();
                    if (va < vb) return -1*dir;
                    if (va > vb) return 1*dir;
                    return 0;
                });
            }
            licenses.forEach((lic, idx) => {
                const tr = document.createElement('tr');
                const days = daysUntilDeadline(lic.deadline);
                if (Number.isFinite(days)) {
                    if (days < 0) tr.classList.add('due-overdue');
                    else if (days <= 7) tr.classList.add('due-soon');
                }
                tr.innerHTML = `
                    <td><span data-bs-toggle="tooltip" title="${licenseTips[lic.name] || lic.notes || ''}">${lic.name}</span></td>
                    <td>
                      <select class="form-select form-select-sm" data-field="status" data-idx="${idx}">
                        <option value="pendiente" ${lic.status==='pendiente'?'selected':''}>Pendiente</option>
                        <option value="solicitado" ${lic.status==='solicitado'?'selected':''}>Solicitado</option>
                        <option value="aprobado" ${lic.status==='aprobado'?'selected':''}>Aprobado</option>
                      </select>
                    </td>
                    <td><input class="form-control form-control-sm ${lic.responsible ? '' : 'is-invalid'}" type="text" data-field="responsible" data-idx="${idx}" value="${lic.responsible || ''}" /></td>
                    <td><input class="form-control form-control-sm ${lic.deadline ? '' : 'is-invalid'}" type="date" data-field="deadline" data-idx="${idx}" value="${lic.deadline || ''}" /></td>
                    <td class="text-end"><input class="form-control form-control-sm" type="number" step="0.01" data-field="cost" data-idx="${idx}" value="${lic.cost || 0}" /></td>
                    <td><input class="form-control form-control-sm" type="text" data-field="notes" data-idx="${idx}" value="${lic.notes || ''}" placeholder="Observaciones (ej. departamento municipal)" /></td>
                `;
                licensesTable.appendChild(tr);
            });
            store.set('plan_licenses', licenses);
            updateVisibleKPIs();
            // Inicializar tooltips de Bootstrap si están disponibles
            if (typeof bootstrap !== 'undefined') {
                const tooltipTriggerList = [].slice.call(document.querySelectorAll('[data-bs-toggle="tooltip"]'));
                tooltipTriggerList.forEach(el => { try { new bootstrap.Tooltip(el); } catch(_) {} });
            }
        }
        const licensesRoot = document.getElementById('licensesTable');
        if (licensesRoot) {
            licensesRoot.addEventListener('change', (e) => {
                const target = e.target;
                const idx = Number(target.getAttribute('data-idx'));
                const field = target.getAttribute('data-field');
                if (!Number.isFinite(idx) || !field) return;
                let val = target.value;
                if (field === 'cost') val = Number(val || 0);
                licenses[idx][field] = val;
                store.set('plan_licenses', licenses);
                // Validación visual ligera
                if (field === 'responsible' || field === 'deadline') {
                    target.classList.toggle('is-invalid', !target.value);
                }
            });
            // Ordenación por cabecera
            if (licensesThead) {
                licensesThead.addEventListener('click', (e) => {
                    const th = e.target.closest('[data-sort]');
                    if (!th) return;
                    const key = th.getAttribute('data-sort');
                    if (licSort.key === key) {
                        licSort.dir = licSort.dir === 'asc' ? 'desc' : 'asc';
                    } else {
                        licSort.key = key; licSort.dir = 'asc';
                    }
                    renderLicenses();
                });
            }
            // Exportación CSV
            if (exportLicensesBtn) {
                exportLicensesBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    const rows = [['Permiso/Licencia','Estado','Responsable','Fecha límite','Costo','Notas']].concat(
                        licenses.map(l => [l.name, l.status, l.responsible||'', l.deadline||'', String(l.cost||0), l.notes||''])
                    );
                    const csv = rows.map(r => r.map(cell => {
                        const s = String(cell ?? '');
                        if (s.includes(',') || s.includes('"') || s.includes('\n')) return '"' + s.replace(/"/g,'""') + '"';
                        return s;
                    }).join(',')).join('\n');
                    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url; a.download = 'licencias_evenza.csv';
                    document.body.appendChild(a); a.click(); document.body.removeChild(a);
                    setTimeout(() => URL.revokeObjectURL(url), 500);
                });
            }
        }
        renderLicenses();

        // Checklist
        checklistItems = Array.from(document.querySelectorAll('.checklist-item'));
        checklistProgress = document.getElementById('checklistProgress');
        function renderChecklist() {
            if (!checklistProgress) return;
            const states = store.get('plan_checklist', {});
            let completed = 0;
            checklistItems.forEach((el) => {
                el.checked = !!states[el.id];
                if (el.checked) completed++;
            });
            const pct = Math.round((completed / (checklistItems.length || 1)) * 100);
            checklistProgress.style.width = `${pct}%`;
            checklistProgress.textContent = `${pct}%`;
            refreshWizardUI();
        }
        checklistItems.forEach((el) => {
            el.addEventListener('change', () => {
                const states = store.get('plan_checklist', {});
                states[el.id] = el.checked;
                store.set('plan_checklist', states);
                renderChecklist();
            });
        });
        renderChecklist();

        // ====== Exportar a PDF (print) ======
        const exportBtn = document.getElementById('exportPdfBtn');
        const summaryBudgetEl = document.getElementById('summaryTotalBudget');
        const summaryVendorsEl = document.getElementById('summaryVendorsCount');
        const summaryStaffEl = document.getElementById('summaryStaffCount');
        const summaryAgendaEl = document.getElementById('summaryAgendaCount');
        const summaryChecklistEl = document.getElementById('summaryChecklistPct');
        const summaryGeneratedEl = document.getElementById('summaryGeneratedAt');
        // KPIs visibles en la parte superior
        function formatCurrencyEUR(value) {
            return `€${Number(value || 0).toLocaleString('es-ES', { minimumFractionDigits: 2 })}`;
        }
        function updateVisibleKPIs() {
            const kpiBudgetEl = document.getElementById('kpiTotalBudget');
            const kpiVendorsEl = document.getElementById('kpiVendorsCount');
            const kpiStaffEl = document.getElementById('kpiStaffCount');
            const kpiAgendaEl = document.getElementById('kpiAgendaCount');
            const kpiLicensesEl = document.getElementById('kpiLicensesCount');
            const kpiChecklistEl = document.getElementById('kpiChecklistPct');
            if (!kpiBudgetEl && !kpiVendorsEl && !kpiStaffEl && !kpiAgendaEl && !kpiLicensesEl && !kpiChecklistEl) return;
            const totalBudget = (store.get('plan_budget_items', []) || []).reduce((acc, it) => acc + (Number(it.cost) || 0), 0);
            const vendorsCount = (store.get('plan_vendors', []) || []).length;
            const staffCount = (store.get('plan_staff', []) || []).length;
            const agendaCount = (store.get('plan_timeline', []) || []).length;
            const licensesData = (store.get('plan_licenses', []) || []);
            const licensesCount = licensesData.length;
            const checklistPct = computeChecklistPct();
            if (kpiBudgetEl) kpiBudgetEl.textContent = formatCurrencyEUR(totalBudget);
            if (kpiVendorsEl) kpiVendorsEl.textContent = vendorsCount;
            if (kpiStaffEl) kpiStaffEl.textContent = staffCount;
            if (kpiAgendaEl) kpiAgendaEl.textContent = agendaCount;
            if (kpiLicensesEl) kpiLicensesEl.textContent = licensesCount;
            if (kpiChecklistEl) kpiChecklistEl.textContent = `${checklistPct}%`;
        }
        function computeChecklistPct() {
            const states = store.get('plan_checklist', {});
            const items = Array.isArray(checklistItems) ? checklistItems : [];
            let total = items.length;
            let completed = items.reduce((acc, el) => acc + (states[el.id] ? 1 : 0), 0);
            return Math.round((completed / (total || 1)) * 100);
        }
        function updatePrintSummary() {
            const totalBudget = (store.get('plan_budget_items', []) || []).reduce((acc, it) => acc + (Number(it.cost) || 0), 0);
            const vendorsCount = (store.get('plan_vendors', []) || []).length;
            const staffCount = (store.get('plan_staff', []) || []).length;
            const agendaCount = (store.get('plan_timeline', []) || []).length;
            const licensesData = (store.get('plan_licenses', []) || []);
            const licensesCount = licensesData.length;
            const licensesTotal = licensesData.reduce((acc, it) => acc + (Number(it.cost) || 0), 0);
            const checklistPct = computeChecklistPct();
            if (summaryBudgetEl) summaryBudgetEl.textContent = formatCurrencyEUR(totalBudget);
            if (summaryVendorsEl) summaryVendorsEl.textContent = vendorsCount;
            if (summaryStaffEl) summaryStaffEl.textContent = staffCount;
            if (summaryAgendaEl) summaryAgendaEl.textContent = agendaCount;
            const licCountEl = document.getElementById('summaryLicensesCount');
            const licTotalEl = document.getElementById('summaryLicensesTotal');
            if (licCountEl) licCountEl.textContent = licensesCount;
            if (licTotalEl) licTotalEl.textContent = formatCurrencyEUR(licensesTotal);
            if (summaryChecklistEl) summaryChecklistEl.textContent = `${checklistPct}%`;
            if (summaryGeneratedEl) summaryGeneratedEl.textContent = new Date().toLocaleString('es-ES');
        }
        if (exportBtn) {
            exportBtn.addEventListener('click', (e) => {
                e.preventDefault();
                updatePrintSummary();
                window.print();
            });
        }

        // ====== Generador IA de planificación ======
        const aiBtn = document.getElementById('aiGenerarBtn');
        const aiCond = document.getElementById('aiCondiciones');
        const aiAmbInterior = document.getElementById('aiAmbienteInterior');
        const aiAmbExterior = document.getElementById('aiAmbienteExterior');
        const aiAlcohol = document.getElementById('aiAlcohol');
        const aiFamilias = document.getElementById('aiFamilias');
        const aiAcc = document.getElementById('aiAccesibilidad');
        const aiVIP = document.getElementById('aiVIP');
        const aiTipo = document.getElementById('aiTipoEvento');
        const aiFecha = document.getElementById('aiFecha');
        const aiInicio = document.getElementById('aiInicio');
        const aiDuracion = document.getElementById('aiDuracion');
        const aiAforo = document.getElementById('aiAforo');
        const aiPresupuesto = document.getElementById('aiPresupuesto');
        const aiProduccion = document.getElementById('aiProduccion');
        const aiUbicacion = document.getElementById('aiUbicacion');
        const aiBuscarBtn = document.getElementById('aiBuscarProveedoresBtn');

        const AI_STATE_KEY = 'eventix_ai_state';
        wizardStepBadge = document.getElementById('wizardStepBadge');
        wizardProgressBar = document.getElementById('wizardProgressBar');
        wizardHint = document.getElementById('wizardHint');
        wizardPrevBtn = document.getElementById('wizardPrevBtn');
        wizardNextBtn = document.getElementById('wizardNextBtn');
        wizardStepTabs = Array.from(document.querySelectorAll('[data-step-tab]'));
        wizardStepSections = Array.from(document.querySelectorAll('[data-step-section]'));
        wizardStep = 1;

        function canGeneratePlanFromInputs() {
            const hasCond = !!(aiCond && aiCond.value && aiCond.value.trim().length);
            const hasParams = [aiTipo, aiInicio, aiDuracion, aiAforo, aiPresupuesto, aiProduccion, aiFecha, aiUbicacion]
                .some(el => el && el.value && String(el.value).trim().length);
            return hasCond || hasParams;
        }

        function isWizardStepComplete(step) {
            if (step === 1) {
                const attendees = Number(aiAforo?.value || 0);
                return attendees > 0 && !!(aiTipo?.value);
            }
            if (step === 2) return (budgetItems || []).length > 0;
            if (step === 3) return (staff || []).some((s) => s?.status === 'Contratado');
            return true;
        }

        function wizardHintByStep(step) {
            if (step === 1) return 'Empieza por asistentes y tipo. Al avanzar, se generará la base del evento.';
            if (step === 2) return 'Ajusta el presupuesto y añade al menos una partida económica.';
            if (step === 3) return 'Contrata el personal (al menos 1) para continuar.';
            return 'Completa la agenda, checklist y licencias para cerrar la planificación.';
        }

        function goToWizardStep(step) {
            const nextStep = Math.max(1, Math.min(4, Number(step) || 1));
            wizardStep = nextStep;
            refreshWizardUI();
            const firstVisibleSection = document.querySelector(`[data-step-section="${wizardStep}"]`);
            if (firstVisibleSection) {
                firstVisibleSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }

        function refreshWizardUI() {
            if (!wizardStepSections.length) return;
            wizardStepSections.forEach((section) => {
                const step = Number(section.getAttribute('data-step-section'));
                section.classList.toggle('d-none', step !== wizardStep);
            });

            wizardStepTabs.forEach((tab) => {
                const step = Number(tab.getAttribute('data-step-tab'));
                const active = step === wizardStep;
                const complete = isWizardStepComplete(step);
                tab.classList.toggle('btn-primary', active);
                tab.classList.toggle('btn-outline-primary', !active && !complete);
                tab.classList.toggle('btn-outline-success', !active && complete);
            });

            if (wizardStepBadge) wizardStepBadge.textContent = `Paso ${wizardStep} de 4`;
            const progress = Math.round((wizardStep / 4) * 100);
            if (wizardProgressBar) {
                wizardProgressBar.style.width = `${progress}%`;
                wizardProgressBar.textContent = `${progress}%`;
            }
            if (wizardHint) wizardHint.textContent = wizardHintByStep(wizardStep);
            if (wizardPrevBtn) wizardPrevBtn.disabled = wizardStep === 1;
            if (wizardNextBtn) wizardNextBtn.textContent = wizardStep === 4 ? 'Finalizar' : 'Siguiente';
        }

        if (wizardPrevBtn) {
            wizardPrevBtn.addEventListener('click', () => {
                goToWizardStep(wizardStep - 1);
            });
        }
        if (wizardNextBtn) {
            wizardNextBtn.addEventListener('click', () => {
                if (!isWizardStepComplete(wizardStep)) {
                    showPlanMessage('Completa este paso antes de continuar.', 'warning');
                    return;
                }
                if (wizardStep === 1 && !canGeneratePlanFromInputs()) {
                    showPlanMessage('Indica asistentes/tipo o añade condiciones para generar el evento.', 'warning');
                    return;
                }
                if (wizardStep < 4) {
                    const nextStep = wizardStep + 1;
                    if (wizardStep === 1 && (budgetItems || []).length === 0 && (staff || []).length === 0 && (agenda || []).length === 0) {
                        try {
                            generatePlan();
                        } catch (err) {
                            console.error(err);
                            showPlanMessage('No se pudo generar el plan automático. Puedes continuar y rellenarlo manualmente.', 'warning');
                        }
                    }
                    goToWizardStep(nextStep);
                } else {
                    showPlanMessage('Planificación completada. Ya puedes exportar o guardar el evento.', 'success');
                }
            });
        }
        wizardStepTabs.forEach((tab) => {
            tab.addEventListener('click', () => {
                const step = Number(tab.getAttribute('data-step-tab'));
                if (!step) return;
                if (step > wizardStep && !isWizardStepComplete(wizardStep)) {
                    showPlanMessage('Termina el paso actual antes de avanzar.', 'warning');
                    return;
                }
                goToWizardStep(step);
            });
        });

        function readAiStateFromDom() {
            return {
                cond: aiCond && aiCond.value ? aiCond.value : '',
                tipo: aiTipo && aiTipo.value ? aiTipo.value : '',
                ubic: aiUbicacion && aiUbicacion.value ? aiUbicacion.value : '',
                ambInterior: !!(aiAmbInterior && aiAmbInterior.checked),
                ambExterior: !!(aiAmbExterior && aiAmbExterior.checked),
                alcohol: !!(aiAlcohol && aiAlcohol.checked),
                familias: !!(aiFamilias && aiFamilias.checked),
                acces: !!(aiAcc && aiAcc.checked),
                vip: !!(aiVIP && aiVIP.checked)
            };
        }

        function persistAiState() {
            try {
                localStorage.setItem(AI_STATE_KEY, JSON.stringify(readAiStateFromDom()));
            } catch (e) {}
        }

        function restoreAiState() {
            try {
                const raw = localStorage.getItem(AI_STATE_KEY);
                if (!raw) return;
                const st = JSON.parse(raw);
                if (aiCond && st.cond && !aiCond.value) aiCond.value = st.cond;
                if (aiTipo && st.tipo && !aiTipo.value) aiTipo.value = st.tipo;
                if (aiUbicacion && st.ubic && !aiUbicacion.value) aiUbicacion.value = st.ubic;
                if (aiAmbInterior && st.ambInterior) aiAmbInterior.checked = true;
                if (aiAmbExterior && st.ambExterior) aiAmbExterior.checked = true;
                if (aiAlcohol && st.alcohol) aiAlcohol.checked = true;
                if (aiFamilias && st.familias) aiFamilias.checked = true;
                if (aiAcc && st.acces) aiAcc.checked = true;
                if (aiVIP && st.vip) aiVIP.checked = true;
            } catch (e) {}
        }

        restoreAiState();

        if (aiCond) aiCond.addEventListener('input', persistAiState);
        [aiAmbInterior, aiAmbExterior, aiAlcohol, aiFamilias, aiAcc, aiVIP, aiTipo, aiUbicacion].forEach((el) => {
            if (el) el.addEventListener('change', persistAiState);
        });
        [aiTipo, aiAforo, aiFecha, aiPresupuesto].forEach((el) => {
            if (!el) return;
            el.addEventListener('change', refreshWizardUI);
            el.addEventListener('input', refreshWizardUI);
        });

        function cloneData(value) {
            return JSON.parse(JSON.stringify(value));
        }

        function showPlanMessage(message, type = 'info') {
            if (!planSaveMsg) return;
            planSaveMsg.className = `alert alert-${type}`;
            planSaveMsg.textContent = message;
            planSaveMsg.classList.remove('d-none');
        }

        function inferPlanName() {
            const explicitName = savedPlanNameInput?.value.trim();
            if (explicitName) return explicitName;
            const eventLabel = aiTipo?.selectedOptions?.[0]?.textContent?.trim() || 'Evento';
            const dateLabel = aiFecha?.value || new Date().toISOString().slice(0, 10);
            return `${eventLabel} ${dateLabel}`;
        }

        function buildEmptyPlanSnapshot() {
            return {
                ai: {
                    cond: '',
                    tipo: 'conferencia',
                    fecha: '',
                    inicio: '18:00',
                    duracion: '3',
                    aforo: '300',
                    presupuesto: '15000',
                    produccion: 'medio',
                    ubicacion: '',
                    ambienteInterior: false,
                    ambienteExterior: false,
                    alcohol: false,
                    familias: false,
                    accesibilidad: false,
                    vip: false
                },
                budgetItems: [],
                vendors: [],
                licenses: [],
                staff: [],
                theme: { name: '', primary: '#f97316', accent: '#22c55e' },
                agenda: [],
                checklist: {}
            };
        }

        function collectPlanSnapshot() {
            return {
                ai: {
                    cond: aiCond?.value || '',
                    tipo: aiTipo?.value || 'conferencia',
                    fecha: aiFecha?.value || '',
                    inicio: aiInicio?.value || '18:00',
                    duracion: aiDuracion?.value || '3',
                    aforo: aiAforo?.value || '300',
                    presupuesto: aiPresupuesto?.value || '15000',
                    produccion: aiProduccion?.value || 'medio',
                    ubicacion: aiUbicacion?.value || '',
                    ambienteInterior: !!aiAmbInterior?.checked,
                    ambienteExterior: !!aiAmbExterior?.checked,
                    alcohol: !!aiAlcohol?.checked,
                    familias: !!aiFamilias?.checked,
                    accesibilidad: !!aiAcc?.checked,
                    vip: !!aiVIP?.checked
                },
                budgetItems: cloneData(budgetItems || []),
                vendors: cloneData(vendors || []),
                licenses: cloneData(licenses || []),
                staff: cloneData(staff || []),
                theme: cloneData(theme || { name: '', primary: '#f97316', accent: '#22c55e' }),
                agenda: cloneData(agenda || []),
                checklist: cloneData(store.get('plan_checklist', {}))
            };
        }

        function applyPlanSnapshot(snapshot) {
            const safe = snapshot || buildEmptyPlanSnapshot();
            const ai = safe.ai || {};
            if (aiCond) aiCond.value = ai.cond || '';
            if (aiTipo) aiTipo.value = ai.tipo || 'conferencia';
            if (aiFecha) aiFecha.value = ai.fecha || '';
            if (aiInicio) aiInicio.value = ai.inicio || '18:00';
            if (aiDuracion) aiDuracion.value = ai.duracion || '3';
            if (aiAforo) aiAforo.value = ai.aforo || '300';
            if (aiPresupuesto) aiPresupuesto.value = ai.presupuesto || '15000';
            if (aiProduccion) aiProduccion.value = ai.produccion || 'medio';
            if (aiUbicacion) aiUbicacion.value = ai.ubicacion || '';
            if (aiAmbInterior) aiAmbInterior.checked = !!ai.ambienteInterior;
            if (aiAmbExterior) aiAmbExterior.checked = !!ai.ambienteExterior;
            if (aiAlcohol) aiAlcohol.checked = !!ai.alcohol;
            if (aiFamilias) aiFamilias.checked = !!ai.familias;
            if (aiAcc) aiAcc.checked = !!ai.accesibilidad;
            if (aiVIP) aiVIP.checked = !!ai.vip;

            budgetItems = Array.isArray(safe.budgetItems) ? cloneData(safe.budgetItems) : [];
            vendors = Array.isArray(safe.vendors) ? cloneData(safe.vendors) : [];
            licenses = Array.isArray(safe.licenses) ? cloneData(safe.licenses) : [];
            staff = Array.isArray(safe.staff) ? cloneData(safe.staff) : [];
            agenda = Array.isArray(safe.agenda) ? cloneData(safe.agenda) : [];
            theme = safe.theme && typeof safe.theme === 'object'
                ? { name: safe.theme.name || '', primary: safe.theme.primary || '#f97316', accent: safe.theme.accent || '#22c55e' }
                : { name: '', primary: '#f97316', accent: '#22c55e' };

            if (themeNameEl) themeNameEl.value = theme.name || '';
            if (themePrimaryEl) themePrimaryEl.value = theme.primary || '#f97316';
            if (themeAccentEl) themeAccentEl.value = theme.accent || '#22c55e';
            if (vendorSearchInput) vendorSearchInput.value = '';
            if (vendorFilterCategory) vendorFilterCategory.value = '';

            store.set('plan_budget_items', budgetItems);
            store.set('plan_vendors', vendors);
            store.set('plan_licenses', licenses);
            store.set('plan_staff', staff);
            store.set('plan_theme', theme);
            store.set('plan_timeline', agenda);
            store.set('plan_checklist', safe.checklist && typeof safe.checklist === 'object' ? safe.checklist : {});
            persistAiState();

            renderBudget();
            renderVendors();
            renderLicenses();
            renderStaff();
            renderTheme();
            renderAgenda();
            renderChecklist();
            updateVisibleKPIs();
            updatePrintSummary();
        }

        function fillSavedPlansSelect() {
            if (!savedPlanSelect) return;
            const currentValue = currentPlanId || savedPlanSelect.value;
            savedPlanSelect.innerHTML = '<option value="">Selecciona una planificación</option>';
            savedPlans.forEach((plan) => {
                const option = document.createElement('option');
                option.value = plan.id;
                const updated = plan.updated_at ? new Date(Number(plan.updated_at)).toLocaleString('es-ES') : '';
                option.textContent = updated ? `${plan.name} · ${updated}` : plan.name;
                savedPlanSelect.appendChild(option);
            });
            if (currentValue && savedPlans.some((plan) => plan.id === currentValue)) {
                savedPlanSelect.value = currentValue;
            }
        }

        async function refreshSavedPlans() {
            const plansResponse = await plansClient.list();
            savedPlans = Array.isArray(plansResponse) ? plansResponse : (plansResponse ? [plansResponse] : []);
            if (planAccountHint && plansClient.getMode() === 'local') {
                const username = window.EventixCurrentUser?.username;
                planAccountHint.textContent = username
                    ? `Tus planificaciones se guardan en este navegador (modo local para ${username}).`
                    : 'Tus planificaciones se guardan en este navegador (modo local).';
            }
            fillSavedPlansSelect();
        }

        async function saveCurrentPlan(forceNew = false) {
            const name = inferPlanName();
            if (savedPlanNameInput) savedPlanNameInput.value = name;
            const payload = collectPlanSnapshot();
            const saved = await plansClient.save({
                id: forceNew ? null : currentPlanId,
                name,
                event_name: name,
                payload
            });
            currentPlanId = saved.id;
            await refreshSavedPlans();
            if (savedPlanSelect) savedPlanSelect.value = currentPlanId;
            showPlanMessage('Planificación guardada correctamente.', 'success');
        }

        async function loadPlanById(planId, options = {}) {
            if (!planId) {
                showPlanMessage('Selecciona primero una planificación guardada.', 'warning');
                return;
            }
            const plan = await plansClient.get(planId);
            currentPlanId = plan.id;
            if (savedPlanNameInput) savedPlanNameInput.value = plan.name || '';
            applyPlanSnapshot(plan.payload);
            if (savedPlanSelect) savedPlanSelect.value = currentPlanId;
            if (!options.silent) {
                showPlanMessage('Planificación cargada correctamente.', 'success');
            }
        }

        async function loadSelectedPlan() {
            const selectedId = savedPlanSelect?.value;
            if (!selectedId) {
                showPlanMessage('Selecciona primero una planificación guardada.', 'warning');
                return;
            }
            await loadPlanById(selectedId);
        }

        function resetPlanEditor() {
            currentPlanId = null;
            if (savedPlanNameInput) savedPlanNameInput.value = '';
            if (savedPlanSelect) savedPlanSelect.value = '';
            applyPlanSnapshot(buildEmptyPlanSnapshot());
        }

        async function initPlanManager() {
            if (!savedPlanSelect) return;
            const setManagerEnabled = (enabled) => {
                [savedPlanSelect, savedPlanNameInput, savePlanBtn, savePlanAsBtn, loadPlanBtn, deletePlanBtn].forEach((el) => {
                    if (!el) return;
                    el.disabled = !enabled;
                });
            };
            try {
                const currentUser = await authReady;
                if (!currentUser?.username) {
                    setManagerEnabled(false);
                    if (planAccountHint) planAccountHint.textContent = 'Inicia sesión para guardar y recuperar tus planificaciones.';
                    showPlanMessage('Accede con tu cuenta para guardar y cargar planificaciones.', 'warning');
                    return;
                }
                setManagerEnabled(true);
                if (planAccountHint) planAccountHint.textContent = `Tus planificaciones se guardan en la cuenta de ${currentUser.username}.`;
                await refreshSavedPlans();
                const planFromUrl = new URLSearchParams(window.location.search).get('plan');
                if (planFromUrl && savedPlans.some((plan) => plan.id === planFromUrl)) {
                    await loadPlanById(planFromUrl, { silent: true });
                } else if (savedPlans.length === 0) {
                    showPlanMessage('Todavía no tienes planificaciones guardadas. Completa tu evento y pulsa Guardar.', 'info');
                }
            } catch (err) {
                if (err?.status === 401) {
                    redirectToLogin();
                    return;
                }
                if (planAccountHint) planAccountHint.textContent = 'No se pudo cargar la cuenta. Intenta iniciar sesión.';
                showPlanMessage('No se pudo acceder a tu cuenta. Intenta iniciar sesión.', 'danger');
            }
        }

        if (savePlanBtn) {
            savePlanBtn.addEventListener('click', async () => {
                try { await saveCurrentPlan(false); } catch (err) { if (err?.status === 401) return redirectToLogin(); showPlanMessage('No se pudo guardar la planificación.', 'danger'); }
            });
        }
        if (savePlanAsBtn) {
            savePlanAsBtn.addEventListener('click', async () => {
                try { await saveCurrentPlan(true); } catch (err) { if (err?.status === 401) return redirectToLogin(); showPlanMessage('No se pudo guardar la planificación como nueva.', 'danger'); }
            });
        }
        if (loadPlanBtn) {
            loadPlanBtn.addEventListener('click', async () => {
                try { await loadSelectedPlan(); } catch (err) { if (err?.status === 401) return redirectToLogin(); showPlanMessage('No se pudo cargar la planificación seleccionada.', 'danger'); }
            });
        }
        if (newPlanBtn) {
            newPlanBtn.addEventListener('click', () => {
                resetPlanEditor();
                showPlanMessage('Has empezado una nueva planificación.', 'info');
            });
        }
        if (deletePlanBtn) {
            deletePlanBtn.addEventListener('click', async () => {
                const selectedId = currentPlanId || savedPlanSelect?.value;
                if (!selectedId) {
                    showPlanMessage('Selecciona una planificación para eliminarla.', 'warning');
                    return;
                }
                if (!confirm('¿Eliminar esta planificación guardada?')) return;
                try {
                    await plansClient.remove(selectedId);
                    resetPlanEditor();
                    await refreshSavedPlans();
                    showPlanMessage('Planificación eliminada.', 'success');
                } catch (err) {
                    if (err?.status === 401) return redirectToLogin();
                    showPlanMessage('No se pudo eliminar la planificación.', 'danger');
                }
            });
        }
        if (savedPlanSelect) {
            savedPlanSelect.addEventListener('change', () => {
                const selected = savedPlans.find((plan) => plan.id === savedPlanSelect.value);
                if (selected && savedPlanNameInput) {
                    savedPlanNameInput.value = selected.name || '';
                }
            });
        }

        function addMinutes(timeStr, mins) {
            const [h, m] = timeStr.split(':').map(Number);
            const date = new Date();
            date.setHours(h, m + mins, 0, 0);
            const hh = String(date.getHours()).padStart(2, '0');
            const mm = String(date.getMinutes()).padStart(2, '0');
            return `${hh}:${mm}`;
        }

        function suggestThemeByType(type) {
            const map = {
                conferencia: { name: 'Jardín Profesional', primary: '#22c55e', accent: '#f97316' },
                concierto: { name: 'Atardecer Musical', primary: '#f97316', accent: '#facc15' },
                webinar: { name: 'Lavanda Digital', primary: '#a855f7', accent: '#f97316' },
                workshop: { name: 'Taller Creativo', primary: '#22c55e', accent: '#a855f7' },
                festival: { name: 'Festival Primavera', primary: '#f97316', accent: '#22c55e' },
                feria: { name: 'Feria Floral', primary: '#facc15', accent: '#22c55e' },
                teatro: { name: 'Escena Coral', primary: '#f97316', accent: '#a855f7' },
                deporte: { name: 'Energía Verde', primary: '#22c55e', accent: '#bef264' }
            };
            return map[type] || { name: 'Evento', primary: '#f97316', accent: '#22c55e' };
        }

        function budgetAllocation(type) {
            // Porcentajes según tipo (decoración, catering, audiovisual, seguridad, transporte, otros)
            const base = {
                conferencia: { decoracion: 12, catering: 28, audiovisual: 32, seguridad: 10, transporte: 6, otros: 12 },
                concierto:   { decoracion: 10, catering: 15, audiovisual: 40, seguridad: 15, transporte: 8, otros: 12 },
                webinar:     { decoracion: 5,  catering: 0,  audiovisual: 55, seguridad: 5,  transporte: 0, otros: 35 },
                workshop:    { decoracion: 12, catering: 18, audiovisual: 28, seguridad: 8,  transporte: 6, otros: 28 },
                festival:    { decoracion: 14, catering: 22, audiovisual: 36, seguridad: 14, transporte: 6, otros: 8 },
                feria:       { decoracion: 18, catering: 16, audiovisual: 26, seguridad: 12, transporte: 8, otros: 20 },
                teatro:      { decoracion: 16, catering: 8,  audiovisual: 34, seguridad: 12, transporte: 6, otros: 24 },
                deporte:     { decoracion: 8,  catering: 12, audiovisual: 34, seguridad: 20, transporte: 12, otros: 14 }
            };
            return base[type] || base['conferencia'];
        }

        function staffRatios(level) {
            // Por cada asistentes: general, seguridad, técnica, azafatas
            const map = {
                basico:  { general: 1/80, seguridad: 1/160, tecnica: 1/260, azafatas: 1/220 },
                medio:   { general: 1/60, seguridad: 1/120, tecnica: 1/200, azafatas: 1/180 },
                alto:    { general: 1/50, seguridad: 1/100, tecnica: 1/150, azafatas: 1/150 }
            };
            return map[level] || map['medio'];
        }

        function generateAgenda(type, start, durationHours) {
            const items = [];
            const durMin = Math.round((Number(durationHours) || 2) * 60);
            const beforeDoors = addMinutes(start, -30);
            items.push({ time: beforeDoors, desc: 'Apertura de puertas' });
            items.push({ time: start, desc: 'Bienvenida y registro' });
            const mid = addMinutes(start, Math.floor(durMin/2));
            const end = addMinutes(start, durMin);
            switch (type) {
                case 'conferencia':
                    items.push({ time: addMinutes(start, 15), desc: 'Keynote' });
                    items.push({ time: addMinutes(start, 60), desc: 'Panel de discusión' });
                    items.push({ time: addMinutes(start, 90), desc: 'Coffee break' });
                    items.push({ time: addMinutes(start, 120), desc: 'Sesiones paralelas' });
                    break;
                case 'concierto':
                    items.push({ time: addMinutes(start, 15), desc: 'Acto principal' });
                    items.push({ time: mid, desc: 'Intermedio' });
                    break;
                case 'webinar':
                    items.push({ time: addMinutes(start, 10), desc: 'Presentación principal' });
                    items.push({ time: mid, desc: 'Q&A' });
                    break;
                case 'workshop':
                    items.push({ time: addMinutes(start, 10), desc: 'Introducción y objetivos' });
                    items.push({ time: mid, desc: 'Ejercicio práctico' });
                    break;
                case 'festival':
                    items.push({ time: addMinutes(start, 15), desc: 'Inicio shows' });
                    items.push({ time: mid, desc: 'Cambio de escenario' });
                    break;
                case 'feria':
                    items.push({ time: addMinutes(start, 15), desc: 'Apertura de stands' });
                    items.push({ time: mid, desc: 'Demostraciones' });
                    break;
                case 'teatro':
                    items.push({ time: addMinutes(start, 10), desc: 'Acto I' });
                    items.push({ time: mid, desc: 'Intermedio' });
                    items.push({ time: addMinutes(mid, 20), desc: 'Acto II' });
                    break;
                case 'deporte':
                    items.push({ time: addMinutes(start, 10), desc: 'Inicio del partido' });
                    items.push({ time: mid, desc: 'Descanso' });
                    break;
            }
            items.push({ time: end, desc: 'Cierre y despedida' });
            return items;
        }

        function generateVendors(type, flags) {
            const suggestions = [];
            const baseVendors = {
                decoracion: ['Studio Deco', 'AmbientArt'],
                catering: ['GastroPro', 'Delicias Express'],
                audiovisual: ['AV Master', 'Sound&Light Co.'],
                seguridad: ['SecureEvent', 'Protec Guard'],
                transporte: ['MoveIt Logistics']
            };
            const alloc = budgetAllocation(type);
            Object.keys(alloc).forEach(cat => {
                if (alloc[cat] > 0 && baseVendors[cat]) {
                    suggestions.push({ name: baseVendors[cat][0], category: cat, contact: '' });
                }
            });
            // Sugerencias por condiciones
            if (flags?.alcohol) suggestions.push({ name: 'Barra & Mixology', category: 'catering', contact: '' });
            if (flags?.acces) suggestions.push({ name: 'Acceso Fácil', category: 'otros', contact: '' });
            if (flags?.exterior) suggestions.push({ name: 'Guardia Outdoor', category: 'seguridad', contact: '' });
            return suggestions;
        }

        function normalizeAlloc(alloc) {
            const sum = Object.values(alloc).reduce((a,b)=>a+b,0) || 1;
            const out = {}; Object.keys(alloc).forEach(k => out[k] = Math.max(0, alloc[k] * 100 / sum));
            return out;
        }

        function inferFromConditions(text) {
            const t = (text || '').toLowerCase();
            const typeMap = [
                { key: 'conciert', type: 'concierto' },
                { key: 'festival', type: 'festival' },
                { key: 'feria', type: 'feria' },
                { key: 'expo', type: 'feria' },
                { key: 'confere', type: 'conferencia' },
                { key: 'webinar', type: 'webinar' },
                { key: 'workshop', type: 'workshop' },
                { key: 'taller', type: 'workshop' },
                { key: 'teatro', type: 'teatro' },
                { key: 'deport', type: 'deporte' },
                { key: 'partido', type: 'deporte' },
                { key: 'marat', type: 'deporte' }
            ];
            let type = 'conferencia';
            for (const m of typeMap) { if (t.includes(m.key)) { type = m.type; break; } }

            // Marcadores generales
            const exterior = t.includes('exterior') || t.includes('aire libre') || t.includes('outdoor');
            const familias = t.includes('familia') || t.includes('niñ');
            const alcohol = t.includes('alcohol') || t.includes('barra') || t.includes('cerveza') || t.includes('vino');
            const acces = t.includes('accesibilidad') || t.includes('discap') || t.includes('rampa');
            const vip = t.includes('vip') || t.includes('prensa') || t.includes('influenc') || t.includes('patrocinador');
            const pet = t.includes('pet') || t.includes('mascota');
            const foodtrucks = t.includes('food truck') || t.includes('foodtruck') || t.includes('camión') || t.includes('gastron');
            const sponsors = t.includes('sponsor') || t.includes('patrocinador');
            const lluvia = t.includes('lluvia') || t.includes('probabilidad de lluvia') || t.includes('tormenta');
            const calor = t.includes('calor') || t.includes('verano') || t.includes('altas temperaturas');
            const frio = t.includes('frío') || t.includes('invierno') || t.includes('bajas temperaturas');
            const carpas = t.includes('carpa') || t.includes('toldo') || t.includes('cubierta');
            const dj = t.includes('dj');
            const live = t.includes('música en vivo') || t.includes('banda') || t.includes('concierto');
            const foto = t.includes('foto') || t.includes('fotografía');
            const video = t.includes('video') || t.includes('vídeo');
            const streaming = t.includes('streaming') || t.includes('transmisión') || t.includes('directo') || t.includes('online');
            const wifi = t.includes('wifi') || t.includes('conectividad');
            const carga = t.includes('carga') || t.includes('power bank') || t.includes('enchufes');
            const merch = t.includes('merch') || t.includes('merchandising') || t.includes('stands');
            const gaming = t.includes('gaming') || t.includes('torneo') || t.includes('e-sports');
            const eco = t.includes('sostenibilidad') || t.includes('reciclaje') || t.includes('eco') || t.includes('verde');
            const sanitarios = t.includes('baños') || t.includes('sanitarios') || t.includes('wc');
            const seguro = t.includes('seguro') || t.includes('responsabilidad civil');
            const primerosAux = t.includes('primeros aux') || t.includes('enfermer') || t.includes('médico');
            const drones = t.includes('drone') || t.includes('dron');

            // Parse números
            let attendees = 200; let budget = 15000; let duration = 3; let start = '18:00';
            const numMatches = t.match(/(\d+[\.,]?\d*)\s*(personas|asistentes|aforo|€|euros|h|hora)/g) || [];
            numMatches.forEach(seg => {
                const n = parseFloat(seg.replace(/[^\d\.,]/g, '').replace(',', '.'));
                if (seg.includes('€') || seg.includes('euro')) budget = Math.round(n);
                else if (seg.includes('h') || seg.includes('hora')) duration = Math.max(0.5, n);
                else { attendees = Math.max(1, Math.round(n)); }
            });
            const timeMatch = t.match(/(\d{1,2}[:\.]\d{2})/);
            if (timeMatch) start = timeMatch[1].replace('.', ':');
            return { type, exterior, familias, alcohol, acces, vip, pet, foodtrucks, sponsors, lluvia, calor, frio, carpas, dj, live, foto, video, streaming, wifi, carga, merch, gaming, eco, sanitarios, seguro, primerosAux, drones, attendees, budget, duration, start };
        }

        function generatePlan() {
            // Inferencia desde condiciones básicas
            let inferred = inferFromConditions(aiCond?.value || '');
            // Parámetros base (fallbacks si el usuario deja todo vacío)
            let type = inferred.type;
            let start = inferred.start || '18:00';
            let duration = Number(inferred.duration || 3);
            let attendees = Math.max(1, Number(inferred.attendees || 200));
            let budget = Math.max(0, Number(inferred.budget || 15000));
            const level = (aiProduccion?.value || 'medio');

            // Overrides explícitos
            if (aiTipo?.value) type = aiTipo.value;
            if (aiInicio?.value) start = aiInicio.value;
            if (aiDuracion?.value) duration = Number(aiDuracion.value);
            if (aiAforo?.value) attendees = Math.max(1, Number(aiAforo.value));
            if (aiPresupuesto?.value) budget = Math.max(0, Number(aiPresupuesto.value));

            let flags = {
                exterior: inferred.exterior,
                familias: inferred.familias,
                alcohol: inferred.alcohol,
                acces: inferred.acces,
                vip: inferred.vip,
                pet: inferred.pet,
                foodtrucks: inferred.foodtrucks,
                sponsors: inferred.sponsors,
                lluvia: inferred.lluvia,
                calor: inferred.calor,
                frio: inferred.frio,
                carpas: inferred.carpas,
                dj: inferred.dj,
                live: inferred.live,
                foto: inferred.foto,
                video: inferred.video,
                streaming: inferred.streaming,
                wifi: inferred.wifi,
                carga: inferred.carga,
                merch: inferred.merch,
                gaming: inferred.gaming,
                eco: inferred.eco,
                sanitarios: inferred.sanitarios,
                seguro: inferred.seguro,
                primerosAux: inferred.primerosAux,
                drones: inferred.drones
            };
            // Overrides por marcadores
            if (aiAmbInterior?.checked) flags.exterior = false;
            if (aiAmbExterior?.checked) flags.exterior = true;
            flags.alcohol = !!aiAlcohol?.checked || flags.alcohol;
            flags.familias = !!aiFamilias?.checked || flags.familias;
            flags.acces = !!aiAcc?.checked || flags.acces;
            flags.vip = !!aiVIP?.checked || flags.vip;

            // RNG con seed y sesgos derivados del texto del cliente
            const seedStr = [
                type, start, duration, attendees, budget, level,
                (aiCond?.value || ''),
                Object.keys(flags).map(k => flags[k] ? '1' : '0').join('')
            ].join('|');
            function mulberry32(a){
                return function(){
                    a |= 0; a = a + 0x6D2B79F5 | 0;
                    let t = Math.imul(a ^ a >>> 15, 1 | a);
                    t = t + Math.imul(t ^ t >>> 7, 61 | t) | 0;
                    return ((t ^ t >>> 14) >>> 0) / 4294967296;
                };
            }
            function hashCode(str){
                let h=0; for(let i=0;i<str.length;i++){ h=((h<<5)-h)+str.charCodeAt(i); h|=0; }
                return h;
            }
            const rng = mulberry32(hashCode(seedStr));
            const tcond = (aiCond?.value || '').toLowerCase();
            const bias = { decoracion:0, audiovisual:0, seguridad:0, transporte:0, catering:0, otros:0 };
            if (tcond.includes('ahorro') || tcond.includes('low cost') || tcond.includes('presupuesto ajustado')) {
                bias.decoracion -= 2; bias.otros -= 1; bias.seguridad += 1; bias.catering -= 1;
            }
            if (tcond.includes('branding') || tcond.includes('marca') || tcond.includes('impacto') || tcond.includes('experiencia') || tcond.includes('wow')) {
                bias.decoracion += 2; bias.audiovisual += 2;
            }
            if (tcond.includes('seguridad')) { bias.seguridad += 2; }
            if (tcond.includes('familia')) { bias.otros += 1; }
            if (tcond.includes('tecnolog') || flags.streaming || flags.wifi) { bias.audiovisual += 1; }
            if (tcond.includes('sostenibilidad') || tcond.includes('eco') || flags.eco) { bias.otros += 1; }

            // Presupuesto
            let alloc = budgetAllocation(type);
            if (flags.exterior) { alloc.seguridad += 5; alloc.transporte += 3; alloc.decoracion = Math.max(5, alloc.decoracion - 5); }
            if (flags.alcohol) { alloc.seguridad += 4; alloc.catering += 5; }
            if (flags.acces) { alloc.otros += 3; }
            if (flags.foodtrucks) { alloc.transporte += 3; alloc.otros += 2; }
            if (flags.sponsors) { alloc.decoracion += 2; alloc.otros += 2; }
            if (flags.streaming) { alloc.audiovisual += 6; }
            if (flags.wifi) { alloc.audiovisual += 3; }
            if (flags.eco) { alloc.otros += 3; }
            if (flags.sanitarios) { alloc.otros += 4; }
            if (flags.seguro) { alloc.otros += 2; }
            if (flags.primerosAux) { alloc.seguridad += 3; }
            if (flags.carpas || flags.lluvia) { alloc.decoracion += 4; }
            if (flags.calor || flags.frio) { alloc.transporte += 2; alloc.otros += 2; }
            alloc = normalizeAlloc(alloc);
            // Variabilidad controlada en distribución presupuestaria según nivel de producción
            const amp = (level === 'basico') ? 1.5 : (level === 'medio') ? 3 : 2;
            Object.keys(alloc).forEach(cat => {
                const jitter = (rng() - 0.5) * 2 * amp + (bias[cat] || 0);
                alloc[cat] = Math.max(3, alloc[cat] + jitter);
            });
            alloc = normalizeAlloc(alloc);
            const concepts = {
                decoracion: 'Decoración temática y señalética',
                catering: 'Catering y bebidas',
                audiovisual: 'Sonido, luces y pantallas',
                seguridad: 'Personal de seguridad y vallas',
                transporte: 'Transporte y logística',
                otros: 'Imprevistos y licencias'
            };
            budgetItems = Object.keys(alloc).map(cat => ({
                concept: concepts[cat],
                category: cat,
                cost: Math.round(budget * alloc[cat] / 100 * 100) / 100
            }));
            if (flags.acces) budgetItems.push({ concept: 'Accesibilidad y señalética inclusiva', category: 'otros', cost: Math.round(budget * 0.02 * 100)/100 });
            if (flags.vip) budgetItems.push({ concept: 'Zona VIP y hospitality', category: 'decoración', cost: Math.round(budget * 0.03 * 100)/100 });
            if (flags.familias) budgetItems.push({ concept: 'Área infantil y monitores', category: 'otros', cost: Math.round(budget * 0.025 * 100)/100 });
            if (flags.pet) budgetItems.push({ concept: 'Zona pet-friendly y señalización', category: 'otros', cost: Math.round(budget * 0.01 * 100)/100 });
            if (flags.foodtrucks) budgetItems.push({ concept: 'Gestión de food trucks y licencias', category: 'otros', cost: Math.round(budget * 0.02 * 100)/100 });
            if (flags.sanitarios) budgetItems.push({ concept: 'Baños móviles y mantenimiento', category: 'otros', cost: Math.round(budget * 0.03 * 100)/100 });
            if (flags.seguro) budgetItems.push({ concept: 'Seguro y responsabilidad civil', category: 'otros', cost: Math.round(budget * 0.015 * 100)/100 });
            if (flags.primerosAux) budgetItems.push({ concept: 'Primeros auxilios y ambulancia', category: 'seguridad', cost: Math.round(budget * 0.02 * 100)/100 });
            if (flags.carpas || flags.lluvia) budgetItems.push({ concept: 'Carpas/Toldos y montaje', category: 'decoración', cost: Math.round(budget * 0.03 * 100)/100 });
            if (flags.calor) budgetItems.push({ concept: 'Climatización: sombra/ventiladores/nebulizadores', category: 'otros', cost: Math.round(budget * 0.02 * 100)/100 });
            if (flags.frio) budgetItems.push({ concept: 'Climatización: calefactores y mantas', category: 'otros', cost: Math.round(budget * 0.02 * 100)/100 });
            if (flags.foto || flags.video) budgetItems.push({ concept: 'Foto y vídeo profesional', category: 'otros', cost: Math.round(budget * 0.025 * 100)/100 });
            if (flags.streaming) budgetItems.push({ concept: 'Streaming y conectividad', category: 'audiovisual', cost: Math.round(budget * 0.03 * 100)/100 });
            if (flags.wifi) budgetItems.push({ concept: 'Red WiFi y soporte técnico', category: 'audiovisual', cost: Math.round(budget * 0.02 * 100)/100 });
            if (flags.carga) budgetItems.push({ concept: 'Estaciones de carga y enchufes', category: 'otros', cost: Math.round(budget * 0.01 * 100)/100 });
            if (flags.merch) budgetItems.push({ concept: 'Merchandising y stands', category: 'transporte', cost: Math.round(budget * 0.02 * 100)/100 });
            if (flags.gaming) budgetItems.push({ concept: 'Zona gaming y equipamiento', category: 'audiovisual', cost: Math.round(budget * 0.03 * 100)/100 });
            if (flags.eco) budgetItems.push({ concept: 'Sostenibilidad y reciclaje', category: 'otros', cost: Math.round(budget * 0.015 * 100)/100 });
            if (flags.drones) budgetItems.push({ concept: 'Drones y permisos', category: 'otros', cost: Math.round(budget * 0.01 * 100)/100 });
            renderBudget();

            // Proveedores sugeridos
            vendors = generateVendors(type, flags);
            // Añadir variabilidad y diversidad de proveedores basada en seed
            const vendorPools = {
                decoracion: ['DecorArte', 'Ambient Event', 'Señalética Pro'],
                catering: ['CaterPlus', 'Sabores Urbanos', 'Mesa & Vino'],
                audiovisual: ['AVMax', 'Luz&Sonido', 'PantallasPro'],
                seguridad: ['SafeEvent', 'Guardianes SL', 'Vallas Rápidas'],
                transporte: ['LogiMove', 'Transporte360', 'Carga Express'],
                otros: ['PermiGest', 'CityLicencias', 'ImprevistosCo']
            };
            const addVendor = (category) => {
                const pool = vendorPools[category];
                if (!pool) return;
                const pick = pool[Math.floor(rng()*pool.length)];
                if (!vendors.some(v => v.name === pick)) vendors.push({ name: pick, category: category, contact: '' });
            };
            ['decoracion','catering','audiovisual','seguridad','transporte','otros'].forEach(cat => { if (rng() < 0.6) addVendor(cat); });
            // Añadir proveedores según condiciones adicionales
            if (flags.foodtrucks) vendors.push({ name: 'FoodTruck Hub', category: 'otros', contact: '' });
            if (flags.carpas || flags.lluvia) vendors.push({ name: 'Carpas Express', category: 'decoracion', contact: '' });
            if (flags.calor || flags.frio) vendors.push({ name: 'ClimaRent', category: 'otros', contact: '' });
            if (flags.sanitarios) vendors.push({ name: 'Sanibox', category: 'otros', contact: '' });
            if (flags.seguro) vendors.push({ name: 'Insurance Events', category: 'otros', contact: '' });
            if (flags.primerosAux) vendors.push({ name: 'FirstAid Co', category: 'seguridad', contact: '' });
            if (flags.foto || flags.video) vendors.push({ name: 'FotoPro', category: 'otros', contact: '' });
            if (flags.streaming) vendors.push({ name: 'Streaming Live', category: 'audiovisual', contact: '' });
            if (flags.wifi) vendors.push({ name: 'WifiBoost', category: 'audiovisual', contact: '' });
            if (flags.merch) vendors.push({ name: 'MerchPoint', category: 'transporte', contact: '' });
            if (flags.gaming) vendors.push({ name: 'Gaming Arena', category: 'audiovisual', contact: '' });
            if (flags.eco) vendors.push({ name: 'EcoGreen', category: 'otros', contact: '' });
            if (flags.drones) vendors.push({ name: 'DroneCam', category: 'otros', contact: '' });
            renderVendors();

            // Licencias generadas por IA
            licenses = generateLicenses(type, flags, attendees, budget, aiFecha?.value || '');
            renderLicenses();

            // Personal
            const ratios = staffRatios(level);
            let generalCount = Math.max(1, Math.ceil(attendees * ratios.general));
            let segRatio = ratios.seguridad + (flags.exterior ? 1/300 : 0) + (flags.alcohol ? 1/300 : 0);
            let segCount = Math.max(1, Math.ceil(attendees * segRatio));
            let techCount = Math.max(1, Math.ceil(attendees * ratios.tecnica));
            let hostCount = Math.max(1, Math.ceil(attendees * ratios.azafatas));
            const varFactor = 1 + ((rng() - 0.5) * 0.25);
            generalCount = Math.max(1, Math.round(generalCount * varFactor));
            segCount = Math.max(1, Math.round(segCount * (varFactor + (bias.seguridad||0)/10)));
            techCount = Math.max(1, Math.round(techCount * (varFactor + (bias.audiovisual||0)/10)));
            hostCount = Math.max(1, Math.round(hostCount * (varFactor + (flags.familias ? 0.1 : 0))));
            const end = addMinutes(start, Math.round(duration*60));
            staff = [];
            for (let i = 0; i < generalCount; i++) staff.push({ name: `Staff ${i+1}`, role: 'Apoyo general', start, end, status: 'Pendiente', rate: defaultRateByRole('Apoyo general') });
            for (let i = 0; i < segCount; i++) staff.push({ name: `Seguridad ${i+1}`, role: 'Seguridad', start, end, status: 'Pendiente', rate: defaultRateByRole('Seguridad') });
            for (let i = 0; i < techCount; i++) staff.push({ name: `Técnico ${i+1}`, role: 'Técnico AV', start, end, status: 'Pendiente', rate: defaultRateByRole('Técnico AV') });
            for (let i = 0; i < hostCount; i++) staff.push({ name: `Azafata ${i+1}`, role: 'Atención y registro', start, end, status: 'Pendiente', rate: defaultRateByRole('Atención y registro') });
            if (flags.vip) staff.push({ name: 'Host VIP', role: 'Hospitality VIP', start, end, status: 'Pendiente', rate: defaultRateByRole('Host VIP') });
            if (flags.familias) staff.push({ name: 'Monitor infantil', role: 'Área infantil', start, end, status: 'Pendiente', rate: defaultRateByRole('Monitor infantil') });
            if (flags.primerosAux) staff.push({ name: 'Paramédico', role: 'Primeros auxilios', start, end, status: 'Pendiente', rate: defaultRateByRole('Paramédico') });
            if (flags.sanitarios) staff.push({ name: 'Limpieza', role: 'Mantenimiento sanitarios', start, end, status: 'Pendiente', rate: defaultRateByRole('Limpieza') });
            if (flags.foto) staff.push({ name: 'Fotógrafo', role: 'Foto', start, end, status: 'Pendiente', rate: defaultRateByRole('Fotógrafo') });
            if (flags.video) staff.push({ name: 'Videógrafo', role: 'Vídeo', start, end, status: 'Pendiente', rate: defaultRateByRole('Videógrafo') });
            if (flags.streaming) staff.push({ name: 'Community/Streaming', role: 'Streaming y redes', start, end, status: 'Pendiente', rate: defaultRateByRole('Streaming') });
            if (flags.wifi) staff.push({ name: 'Técnico red', role: 'Red/WiFi', start, end, status: 'Pendiente', rate: defaultRateByRole('Técnico red') });
            if (flags.sponsors) staff.push({ name: 'Runner sponsors', role: 'Patrocinadores', start, end, status: 'Pendiente', rate: defaultRateByRole('Coordinador') });
            if (flags.gaming) staff.push({ name: 'Coordinador gaming', role: 'Zona gaming', start, end, status: 'Pendiente', rate: defaultRateByRole('Coordinador') });
            if (flags.eco) staff.push({ name: 'Responsable sostenibilidad', role: 'Reciclaje/eco', start, end, status: 'Pendiente', rate: defaultRateByRole('Coordinador') });
            renderStaff();

            // Tema sugerido
            theme = suggestThemeByType(type);
            if (flags.familias) theme = { name: 'Family Fun', primary: '#f59e0b', accent: '#22c55e' };
            if (flags.exterior && type !== 'festival') theme = { name: 'Outdoor Fresh', primary: '#0ea5e9', accent: '#10b981' };
            if (!flags.familias && !(flags.exterior && type !== 'festival')) {
                const themeOptions = [
                    { name: 'Elegant Night', primary: '#1f2937', accent: '#d97706' },
                    { name: 'Tech Glow', primary: '#0ea5e9', accent: '#a78bfa' },
                    { name: 'Green Breeze', primary: '#10b981', accent: '#22c55e' }
                ];
                theme = themeOptions[Math.floor(rng()*themeOptions.length)];
            }
            renderTheme();

            // Agenda
            agenda = generateAgenda(type, start, duration);
            if (flags.familias) agenda.push({ time: addMinutes(start, 20), desc: 'Actividad para niños' });
            if (flags.vip) agenda.push({ time: addMinutes(start, 10), desc: 'Recepción VIP' });
            if (flags.dj) agenda.push({ time: addMinutes(start, 30), desc: 'DJ set' });
            if (flags.live) agenda.push({ time: addMinutes(start, 60), desc: 'Actuación en vivo' });
            if (flags.sponsors) agenda.push({ time: addMinutes(start, 45), desc: 'Bloque patrocinadores' });
            if (flags.gaming) agenda.push({ time: addMinutes(start, 90), desc: 'Torneo gaming' });
            if (flags.eco) agenda.push({ time: addMinutes(start, 120), desc: 'Dinámica de reciclaje' });
            // Variar ligeramente horarios para simular ajustes operativos
            agenda = agenda.map(item => {
                const offset = Math.round((rng() - 0.5) * 12); // +/- 6–12 minutos
                return { ...item, time: addMinutes(item.time || start, offset) };
            });
            renderAgenda();

            // Guardar
            store.set('plan_budget_items', budgetItems);
            store.set('plan_vendors', vendors);
            store.set('plan_licenses', licenses);
            store.set('plan_staff', staff);
            store.set('plan_theme', theme);
            store.set('plan_timeline', agenda);

            // Actualizar métricas visibles y resumen imprimible
            updateVisibleKPIs();
            updatePrintSummary();

            // Feedback rápido
            const toastEl = document.createElement('div');
            toastEl.className = 'alert alert-success mt-3';
            toastEl.textContent = 'Plan generado automáticamente con parámetros seleccionados.';
            planRoot.insertBefore(toastEl, planRoot.children[1] || null);
            setTimeout(() => { toastEl.remove(); }, 2500);
        }

        if (aiBtn) {
            aiBtn.addEventListener('click', async (e) => {
                e.preventDefault();
                if (!canGeneratePlanFromInputs()) {
                    showPlanMessage('Indica asistentes/tipo o añade condiciones para generar el evento.', 'warning');
                    return;
                }
                try {
                    generatePlan();
                } catch (err) {
                    console.error(err);
                    showPlanMessage('No se pudo generar el plan automático. Revisa los datos e inténtalo de nuevo.', 'danger');
                    return;
                }
                if (wizardStep === 1) goToWizardStep(2);
            });
        }

        // ====== Búsqueda de proveedores reales (web) ======
        function buildVendorQueries(type, flags, location) {
            const loc = (location || '').trim();
            const base = [];
            const map = {
                decoracion: 'proveedores decoración eventos',
                catering: 'catering eventos',
                audiovisual: 'sonido luces pantallas eventos',
                seguridad: 'seguridad eventos',
                transporte: 'transporte logística eventos',
                otros: 'licencias permisos eventos'
            };
            const cats = Object.keys(map);
            cats.forEach(cat => base.push(loc ? `${map[cat]} ${loc}` : map[cat]));
            // Añadir según flags
            if (flags.foodtrucks) base.push(loc ? `food trucks eventos ${loc}` : 'food trucks eventos');
            if (flags.carpas || flags.lluvia) base.push(loc ? `alquiler carpas toldos ${loc}` : 'alquiler carpas toldos');
            if (flags.sanitarios) base.push(loc ? `baños móviles eventos ${loc}` : 'baños móviles eventos');
            if (flags.primerosAux) base.push(loc ? `ambulancia primeros auxilios eventos ${loc}` : 'ambulancia primeros auxilios eventos');
            if (flags.streaming) base.push(loc ? `streaming directo eventos ${loc}` : 'streaming directo eventos');
            if (flags.wifi) base.push(loc ? `wifi eventos ${loc}` : 'wifi eventos');
            if (flags.merch) base.push(loc ? `merchandising eventos ${loc}` : 'merchandising eventos');
            if (flags.gaming) base.push(loc ? `gaming eventos ${loc}` : 'gaming eventos');
            if (flags.eco) base.push(loc ? `sostenibilidad reciclaje eventos ${loc}` : 'sostenibilidad reciclaje eventos');
            if (flags.drones) base.push(loc ? `drones eventos permisos ${loc}` : 'drones eventos permisos');
            return Array.from(new Set(base));
        }

        function deriveVendorCategories(type, flags) {
            const cats = new Set();
            const t = (type || '').toLowerCase();
            const add = (c) => cats.add(c);
            if (t.includes('concierto')) {
                add('audiovisual'); add('seguridad'); add('transporte'); add('catering'); add('decoracion');
            } else if (t.includes('conferencia') || t.includes('congreso')) {
                add('audiovisual'); add('catering'); add('transporte'); add('decoracion');
            } else if (t.includes('feria') || t.includes('expo')) {
                add('decoracion'); add('transporte'); add('audiovisual'); add('seguridad');
            } else {
                add('decoracion'); add('catering'); add('audiovisual'); add('seguridad'); add('transporte');
            }
            if (flags.streaming || flags.wifi || flags.gaming) add('audiovisual');
            if (flags.drones) add('audiovisual');
            if (flags.merch) add('otros');
            if (flags.eco) add('otros');
            if (flags.foodtrucks) add('catering');
            if (flags.carpas) add('decoracion');
            if (flags.sanitarios) add('otros');
            return Array.from(cats);
        }

        async function searchRealVendors(queries, location, categories) {
            const resp = await fetch('/api/vendors/search', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ queries, location, categories })
            });
            if (resp.status === 401) throw new Error('AUTH');
            if (resp.status === 402) throw new Error('PAY');
            if (!resp.ok) throw new Error('HTTP');
            return resp.json();
        }

        function buildSearchLinksFallback(queries) {
            return queries.map(q => {
                const enc = encodeURIComponent(q);
                const results = [
                    { title: 'Google', url: `https://www.google.com/search?q=${enc}` },
                    { title: 'Google Maps', url: `https://www.google.com/maps/search/${enc}` },
                    { title: 'DuckDuckGo', url: `https://duckduckgo.com/?q=${enc}` },
                    { title: 'Bing', url: `https://www.bing.com/search?q=${enc}` }
                ];
                return { query: q, results };
            });
        }

        function renderRealVendors(groups) {
            const container = document.getElementById('realVendorResults');
            if (!container) return;
            container.innerHTML = '';
            groups.forEach(g => {
                const title = document.createElement('h6');
                title.textContent = g.query;
                title.className = 'mt-2';
                container.appendChild(title);
                const ul = document.createElement('ul');
                ul.className = 'list-unstyled';
                (g.results || []).slice(0, 5).forEach(r => {
                    const li = document.createElement('li');
                    const safeHref = (r && r.url && /^https?:\/\//.test(r.url))
                        ? r.url
                        : `https://www.google.com/search?q=${encodeURIComponent(g.query)}`;
                    const label = r && (r.title || r.url) ? (r.title || r.url) : safeHref;
                    li.innerHTML = `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${label}</a>${r && r.snippet ? ' — ' + r.snippet : ''}`;
                    ul.appendChild(li);
                });
                container.appendChild(ul);
            });
        }

        if (aiBuscarBtn) {
            aiBuscarBtn.addEventListener('click', (e) => {
                e.preventDefault();
                persistAiState();
                const inferred = inferFromConditions(aiCond && aiCond.value ? aiCond.value : '');
                const type = aiTipo && aiTipo.value ? aiTipo.value : inferred.type;
                const flags = {
                    exterior: inferred.exterior,
                    familias: inferred.familias,
                    alcohol: inferred.alcohol,
                    acces: inferred.acces,
                    vip: inferred.vip,
                    pet: inferred.pet,
                    foodtrucks: inferred.foodtrucks,
                    sponsors: inferred.sponsors,
                    lluvia: inferred.lluvia,
                    calor: inferred.calor,
                    frio: inferred.frio,
                    carpas: inferred.carpas,
                    dj: inferred.dj,
                    live: inferred.live,
                    foto: inferred.foto,
                    video: inferred.video,
                    streaming: inferred.streaming,
                    wifi: inferred.wifi,
                    carga: inferred.carga,
                    merch: inferred.merch,
                    gaming: inferred.gaming,
                    eco: inferred.eco,
                    sanitarios: inferred.sanitarios,
                    seguro: inferred.seguro,
                    primerosAux: inferred.primerosAux,
                    drones: inferred.drones
                };
                if (aiAmbInterior && aiAmbInterior.checked) flags.exterior = false;
                if (aiAmbExterior && aiAmbExterior.checked) flags.exterior = true;
                flags.alcohol = !!(aiAlcohol && aiAlcohol.checked) || flags.alcohol;
                flags.familias = !!(aiFamilias && aiFamilias.checked) || flags.familias;
                flags.acces = !!(aiAcc && aiAcc.checked) || flags.acces;
                flags.vip = !!(aiVIP && aiVIP.checked) || flags.vip;
                const location = aiUbicacion && aiUbicacion.value ? aiUbicacion.value : '';
                const queries = buildVendorQueries(type, flags, location);
                const container = document.getElementById('realVendorResults');
                if (!container) return;
                container.innerHTML = '<div class="text-muted text-center py-2">Generando búsquedas recomendadas…</div>';
                aiBuscarBtn.disabled = true;
                const groups = buildSearchLinksFallback(queries);
                renderRealVendors(groups);
                aiBuscarBtn.disabled = false;
            });
        }

        initPlanManager();
        refreshWizardUI();
    }

    const myEventsRoot = document.getElementById('my-events-root');
    if (myEventsRoot) {
        const eventsList = document.getElementById('eventsList');
        const eventsEmpty = document.getElementById('eventsEmpty');
        const eventsCount = document.getElementById('eventsCount');
        const eventsLastUpdate = document.getElementById('eventsLastUpdate');
        const eventsSearchInput = document.querySelector('.header-search input');
        const newEventPlanBtn = document.getElementById('newEventPlanBtn');
        const refreshEventsBtn = document.getElementById('refreshEventsBtn');
        const eventsMsg = document.getElementById('eventsMsg');
        let myPlans = [];

        function showEventsMessage(message, type = 'info') {
            if (!eventsMsg) return;
            eventsMsg.className = `alert alert-${type}`;
            eventsMsg.textContent = message;
            eventsMsg.classList.remove('d-none');
        }

        function hideEventsMessage() {
            if (!eventsMsg) return;
            eventsMsg.classList.add('d-none');
            eventsMsg.textContent = '';
        }

        function formatPlanDate(ts) {
            if (!ts) return 'Sin fecha';
            return new Date(Number(ts)).toLocaleString('es-ES');
        }

        function renderMyPlans() {
            if (!eventsList) return;
            eventsList.innerHTML = '';
            if (eventsCount) eventsCount.textContent = String(myPlans.length);
            const query = (eventsSearchInput?.value || '').trim().toLowerCase();
            const visiblePlans = query
                ? myPlans.filter((plan) => (plan.name || '').toLowerCase().includes(query))
                : myPlans;
            if (eventsLastUpdate) {
                eventsLastUpdate.textContent = myPlans.length
                    ? `Última sincronización: ${new Date().toLocaleString('es-ES')}`
                    : 'Todavía no hay planificaciones guardadas.';
            }
            if (!visiblePlans.length) {
                eventsEmpty?.classList.remove('d-none');
                if (eventsEmpty && query) {
                    eventsEmpty.querySelector('h2').textContent = 'No hay coincidencias con tu búsqueda';
                    eventsEmpty.querySelector('p').textContent = 'Prueba con otro nombre o crea una nueva planificación.';
                } else if (eventsEmpty) {
                    eventsEmpty.querySelector('h2').textContent = 'Todavía no tienes eventos guardados';
                    eventsEmpty.querySelector('p').textContent = 'Crea tu primera planificación y guárdala para recuperarla cuando quieras.';
                }
                return;
            }
            eventsEmpty?.classList.add('d-none');

            visiblePlans.forEach((plan) => {
                const card = document.createElement('article');
                card.className = 'dashboard-card mb-3';
                card.innerHTML = `
                    <div class="d-flex flex-column flex-lg-row justify-content-between gap-3">
                        <div>
                            <div class="d-flex align-items-center gap-2 mb-2">
                                <h2 class="h5 mb-0">${plan.name || 'Plan sin nombre'}</h2>
                                <span class="badge text-bg-light border">Guardado</span>
                            </div>
                            <p class="text-muted mb-2">Ultima actualizacion: ${formatPlanDate(plan.updated_at)}</p>
                            <p class="mb-0 small text-muted">Abre esta planificación para seguir editando presupuesto, proveedores, agenda y checklist del evento.</p>
                        </div>
                        <div class="d-flex flex-wrap gap-2 align-items-start">
                            <a class="btn btn-primary btn-sm" href="planificacion.html?plan=${encodeURIComponent(plan.id)}">Abrir</a>
                            <button class="btn btn-outline-primary btn-sm" type="button" data-action="duplicate" data-id="${plan.id}">Duplicar</button>
                            <button class="btn btn-outline-danger btn-sm" type="button" data-action="delete" data-id="${plan.id}">Eliminar</button>
                        </div>
                    </div>
                `;
                eventsList.appendChild(card);
            });
        }

        async function refreshMyPlans() {
            hideEventsMessage();
            const plansResponse = await plansClient.list();
            myPlans = Array.isArray(plansResponse) ? plansResponse : (plansResponse ? [plansResponse] : []);
            renderMyPlans();
        }

        async function duplicatePlan(planId) {
            const sourcePlan = await plansClient.get(planId);
            const baseName = sourcePlan.name || 'Plan sin nombre';
            await plansClient.save({
                id: null,
                name: `${baseName} copia`,
                event_name: `${baseName} copia`,
                payload: sourcePlan.payload
            });
            await refreshMyPlans();
            showEventsMessage('Planificación duplicada correctamente.', 'success');
        }

        async function deletePlanFromList(planId) {
            await plansClient.remove(planId);
            await refreshMyPlans();
            showEventsMessage('Planificación eliminada correctamente.', 'success');
        }

        if (newEventPlanBtn) {
            newEventPlanBtn.addEventListener('click', () => {
                window.location.href = 'planificacion.html';
            });
        }

        if (refreshEventsBtn) {
            refreshEventsBtn.addEventListener('click', async () => {
                try {
                    await refreshMyPlans();
                    showEventsMessage('Listado actualizado.', 'info');
                } catch {
                    showEventsMessage('No se pudo actualizar el listado de eventos.', 'danger');
                }
            });
        }

        if (eventsSearchInput) {
            eventsSearchInput.addEventListener('input', renderMyPlans);
        }

        if (eventsList) {
            eventsList.addEventListener('click', async (event) => {
                const button = event.target.closest('button[data-action]');
                if (!button) return;
                const planId = button.getAttribute('data-id');
                const action = button.getAttribute('data-action');
                try {
                    if (action === 'duplicate') {
                        await duplicatePlan(planId);
                    } else if (action === 'delete') {
                        if (!confirm('¿Eliminar esta planificación de tu cuenta?')) return;
                        await deletePlanFromList(planId);
                    }
                } catch (err) {
                    if (err?.status === 401) return redirectToLogin();
                    showEventsMessage('No se pudo completar la acción sobre la planificación.', 'danger');
                }
            });
        }

        authReady.then(async (currentUser) => {
            try {
                if (!currentUser?.username) {
                    showEventsMessage('Inicia sesión para ver tus eventos guardados.', 'warning');
                    return;
                }
                await refreshMyPlans();
            } catch (err) {
                if (err?.status === 401) return redirectToLogin();
                showEventsMessage('No se pudo cargar el listado de eventos.', 'danger');
            }
        }).catch(() => {
            showEventsMessage('No se pudo cargar tu cuenta de cliente.', 'danger');
        });
    }

});

// Lógica para simular la generación de campañas en marketing.html
if (document.getElementById('generarCampañaBtn')) {
    const generarBtn = document.getElementById('generarCampañaBtn');
    const resultadoDiv = document.getElementById('resultadoIA');

    function simularGeneracionIA() {
        const tipo = document.getElementById('tipoEvento').value;
        const audiencia = document.getElementById('audiencia').value.trim() || 'Público objetivo';

        // Estado de carga accesible
        resultadoDiv.setAttribute('aria-busy', 'true');
        resultadoDiv.innerHTML = [
            '<div class="text-center" role="status" aria-live="assertive">',
            '  <div class="spinner-border text-primary" role="status"><span class="visually-hidden">Generando estrategia…</span></div>',
            '  <p class="mt-2 mb-0">Analizando datos históricos y tendencias…</p>',
            '</div>'
        ].join('');

        // Simular tiempo de cálculo de IA
        setTimeout(() => {
            let copyTitulo = '';
            let copyTexto = '';
            let segmentacionTitulo = '';
            let segmentacionTexto = '';

            if (tipo === 'conferencia') {
                copyTitulo = 'Copy sugerido (LinkedIn/Email)';
                copyTexto = 'Asegura tu lugar en la Conferencia Tech 2026. Conoce a líderes en la industria. Regístrate antes de la medianoche para obtener un 20% de descuento extra.';
                segmentacionTitulo = 'Estrategia de segmentación';
                segmentacionTexto = `Prioriza LinkedIn y Google Ads. Audiencia: ${audiencia}, con interés en “Cloud Computing” y “AI Ethics”.`;
            } else if (tipo === 'concierto') {
                copyTitulo = 'Copy sugerido (Instagram/TikTok)';
                copyTexto = '¡Siente la energía! El Concierto del Año está a la vuelta de la esquina. ¡Últimas entradas disponibles! Usa el hashtag #EvenzaVibes.';
                segmentacionTitulo = 'Estrategia de segmentación';
                segmentacionTexto = 'Enfoca en Instagram Stories y TikTok. Audiencia: 18–25 años, con interés en “Música en vivo” y artistas similares.';
            } else if (tipo === 'webinar') {
                copyTitulo = 'Copy sugerido (Email/LinkedIn)';
                copyTexto = 'Aprende con expertos sin moverte de casa. Regístrate al webinar y recibe materiales exclusivos.';
                segmentacionTitulo = 'Estrategia de segmentación';
                segmentacionTexto = `Campañas en LinkedIn y email marketing. Audiencia: ${audiencia}, interesados en formación continua y referencias de autoridad.`;
            } else if (tipo === 'workshop') {
                copyTitulo = 'Copy sugerido (Twitter/Email)';
                copyTexto = 'Manos a la obra: workshop práctico con plazas limitadas. Reserva ahora y obtén certificado.';
                segmentacionTitulo = 'Estrategia de segmentación';
                segmentacionTexto = 'Google Search + comunidades nicho. Audiencia con intención alta y búsqueda activa de “curso práctico”.';
            } else if (tipo === 'festival') {
                copyTitulo = 'Copy sugerido (Instagram/TikTok)';
                copyTexto = 'Vive la experiencia total: música, gastronomía y arte. Compra tu pase ahora.';
                segmentacionTitulo = 'Estrategia de segmentación';
                segmentacionTexto = 'Influencers locales + UGC. Audiencia con afinidad cultural y desplazamiento regional.';
            } else if (tipo === 'feria') {
                copyTitulo = 'Copy sugerido (LinkedIn/Email)';
                copyTexto = 'Conecta con marcas y descubre innovaciones en la expo. Agenda tus reuniones ahora.';
                segmentacionTitulo = 'Estrategia de segmentación';
                segmentacionTexto = 'Retargeting de visitantes previos + lookalike. Audiencia B2B y decisores.';
            } else if (tipo === 'teatro') {
                copyTitulo = 'Copy sugerido (Instagram/Facebook)';
                copyTexto = 'Una historia que te atrapará. Entradas disponibles para funciones de fin de semana.';
                segmentacionTitulo = 'Estrategia de segmentación';
                segmentacionTexto = 'Segmentos de interés cultural y residentes cercanos. Horarios vespertinos.';
            } else if (tipo === 'deporte') {
                copyTitulo = 'Copy sugerido (Instagram/Twitter)';
                copyTexto = 'Siente la adrenalina en vivo. Acompaña a tu equipo y asegura tu entrada.';
                segmentacionTitulo = 'Estrategia de segmentación';
                segmentacionTexto = 'Fan bases y seguidores oficiales. Push en días de partido y horarios clave.';
            } else {
                copyTitulo = 'Copy sugerido (Email directo)';
                copyTexto = 'Potencia tu red. Nuestro evento corporativo ofrece oportunidades únicas. Confirma tu asistencia personal.';
                segmentacionTitulo = 'Estrategia de segmentación';
                segmentacionTexto = 'Prioriza la base de datos de emails. Audiencia: Gerentes y Directores del sector relevante.';
            }

            resultadoDiv.innerHTML = `
                <p class="fw-bold mb-2">✅ Estrategia generada con éxito</p>
                <p class="mb-1"><strong>${copyTitulo}:</strong> ${copyTexto}</p>
                <hr>
                <p class="mb-1"><strong>${segmentacionTitulo}:</strong> ${segmentacionTexto}</p>
                <p class="mt-3 mb-0"><small class="text-success">Nivel de confianza: 92% (basado en 5.000 campañas previas)</small></p>
            `;

            resultadoDiv.setAttribute('aria-busy', 'false');

            // Traza mínima para analítica (puede conectarse a backend en el futuro)
            console.info('[EventixAI] generate_campaign_clicked', { tipo, audiencia, ts: Date.now() });
        }, 1500);
    }

    generarBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        simularGeneracionIA();
    });
}

/* =========================================
   GÉSTION DE ASISTENTES (asistentes.html)
   ========================================= */
document.addEventListener('DOMContentLoaded', () => {
    const attendeeForm = document.getElementById('attendeeForm');
    const attendeesTableBody = document.getElementById('attendeesTableBody');
    const searchAttendee = document.getElementById('searchAttendee');

    if (attendeeForm && attendeesTableBody) {
        let attendees = JSON.parse(localStorage.getItem('eventix_attendees') || '[]');

        function saveAttendees() {
            localStorage.setItem('eventix_attendees', JSON.stringify(attendees));
            renderAttendees();
            updateAttendeeStats();
        }

        function updateAttendeeStats() {
            const total = attendees.length;
            const confirmed = attendees.filter(a => a.status === 'Confirmado').length;
            const vip = attendees.filter(a => a.type === 'VIP').length;

            if(document.getElementById('totalAttendees')) document.getElementById('totalAttendees').textContent = total;
            if(document.getElementById('confirmedAttendees')) document.getElementById('confirmedAttendees').textContent = confirmed;
            if(document.getElementById('vipAttendees')) document.getElementById('vipAttendees').textContent = vip;
        }

        function renderAttendees() {
            const filter = searchAttendee ? searchAttendee.value.toLowerCase() : '';
            attendeesTableBody.innerHTML = '';
            
            const filtered = attendees.filter(a => 
                a.name.toLowerCase().includes(filter) || 
                a.email.toLowerCase().includes(filter)
            );

            if (filtered.length === 0) {
                document.getElementById('noAttendeesMsg')?.classList.remove('d-none');
            } else {
                document.getElementById('noAttendeesMsg')?.classList.add('d-none');
                filtered.forEach((att) => {
                    const row = document.createElement('tr');
                    // Find index in main array
                    const originalIndex = attendees.indexOf(att);
                    
                    row.innerHTML = `
                        <td><div class="fw-medium">${att.name}</div></td>
                        <td><div class="text-muted small">${att.email || '-'}</div></td>
                        <td><span class="badge bg-secondary bg-opacity-10 text-secondary border border-secondary border-opacity-25">${att.type}</span></td>
                        <td>
                            <span class="badge ${att.status === 'Confirmado' ? 'bg-success text-success bg-opacity-10' : (att.status === 'Cancelado' ? 'bg-danger text-danger bg-opacity-10' : 'bg-warning text-warning bg-opacity-10')} border border-opacity-25">
                                ${att.status}
                            </span>
                        </td>
                        <td class="text-end">
                            <button class="btn btn-sm btn-icon btn-ghost-danger delete-att-btn" data-index="${originalIndex}" title="Eliminar">
                                <i class="bi bi-trash"></i>
                            </button>
                        </td>
                    `;
                    attendeesTableBody.appendChild(row);
                });

                document.querySelectorAll('.delete-att-btn').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        const idx = parseInt(e.target.closest('button').dataset.index);
                        if(confirm('¿Eliminar asistente?')) {
                            attendees.splice(idx, 1);
                            saveAttendees();
                        }
                    });
                });
            }
        }

        attendeeForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const newAtt = {
                name: document.getElementById('attName').value,
                email: document.getElementById('attEmail').value,
                type: document.getElementById('attType').value,
                status: document.getElementById('attStatus').value,
                date: new Date().toISOString()
            };
            attendees.push(newAtt);
            saveAttendees();
            attendeeForm.reset();
        });

        if (searchAttendee) {
            searchAttendee.addEventListener('input', renderAttendees);
        }

        if (document.getElementById('exportAttendeesBtn')) {
            document.getElementById('exportAttendeesBtn').addEventListener('click', () => {
                const csvContent = "data:text/csv;charset=utf-8," 
                    + "Nombre,Email,Tipo,Estado,Fecha\n"
                    + attendees.map(e => `${e.name},${e.email},${e.type},${e.status},${e.date}`).join("\n");
                const encodedUri = encodeURI(csvContent);
                const link = document.createElement("a");
                link.setAttribute("href", encodedUri);
                link.setAttribute("download", "asistentes_evenza.csv");
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
            });
        }

        renderAttendees();
        updateAttendeeStats();
    }
});

/* =========================================
   FINANZAS (finanzas.html)
   ========================================= */
document.addEventListener('DOMContentLoaded', () => {
    const financeForm = document.getElementById('financeForm');
    const financeTableBody = document.getElementById('financeTableBody');

    if (financeForm && financeTableBody) {
        let transactions = JSON.parse(localStorage.getItem('eventix_finances') || '[]');

        function saveFinance() {
            localStorage.setItem('eventix_finances', JSON.stringify(transactions));
            renderFinance();
            updateFinanceStats();
        }

        function updateFinanceStats() {
            const income = transactions.filter(t => t.type === 'income').reduce((acc, curr) => acc + parseFloat(curr.amount), 0);
            const expenses = transactions.filter(t => t.type === 'expense').reduce((acc, curr) => acc + parseFloat(curr.amount), 0);
            
            if(document.getElementById('totalBudgetDisplay')) document.getElementById('totalBudgetDisplay').textContent = `€${income.toLocaleString('es-ES', {minimumFractionDigits: 2})}`;
            if(document.getElementById('totalExpensesDisplay')) document.getElementById('totalExpensesDisplay').textContent = `€${expenses.toLocaleString('es-ES', {minimumFractionDigits: 2})}`;
            if(document.getElementById('totalIncomeDisplay')) document.getElementById('totalIncomeDisplay').textContent = `€${income.toLocaleString('es-ES', {minimumFractionDigits: 2})}`;
            
            const balance = income - expenses;
            const balEl = document.getElementById('balanceDisplay');
            if(balEl) {
                balEl.textContent = `€${balance.toLocaleString('es-ES', {minimumFractionDigits: 2})}`;
                balEl.className = `stat-value ${balance >= 0 ? 'text-success' : 'text-danger'}`;
            }
        }

        function renderFinance() {
            financeTableBody.innerHTML = '';
            
            if (transactions.length === 0) {
                document.getElementById('noFinanceMsg')?.classList.remove('d-none');
            } else {
                document.getElementById('noFinanceMsg')?.classList.add('d-none');
                // Sort by date desc
                const sorted = [...transactions].sort((a, b) => new Date(b.date) - new Date(a.date));
                
                sorted.forEach((t) => {
                    const originalIndex = transactions.indexOf(t);
                    const row = document.createElement('tr');
                    const isExp = t.type === 'expense';
                    row.innerHTML = `
                        <td><div class="text-muted small">${new Date(t.date).toLocaleDateString()}</div></td>
                        <td><div class="fw-medium">${t.concept}</div></td>
                        <td><span class="badge bg-light text-dark border">${t.category}</span></td>
                        <td class="text-end">
                            <span class="${isExp ? 'text-danger' : 'text-success'} fw-bold">
                                ${isExp ? '-' : '+'}€${parseFloat(t.amount).toLocaleString('es-ES', {minimumFractionDigits: 2})}
                            </span>
                        </td>
                        <td class="text-end">
                            <button class="btn btn-sm btn-icon btn-ghost-danger delete-fin-btn" data-index="${originalIndex}" title="Eliminar">
                                <i class="bi bi-trash"></i>
                            </button>
                        </td>
                    `;
                    financeTableBody.appendChild(row);
                });

                document.querySelectorAll('.delete-fin-btn').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        const idx = parseInt(e.target.closest('button').dataset.index);
                        if(confirm('¿Eliminar transacción?')) {
                            transactions.splice(idx, 1);
                            saveFinance();
                        }
                    });
                });
            }
        }

        financeForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const newTrans = {
                concept: document.getElementById('finConcept').value,
                amount: parseFloat(document.getElementById('finAmount').value),
                type: document.getElementById('finType').value,
                category: document.getElementById('finCategory').value,
                date: document.getElementById('finDate').value,
                id: Date.now()
            };
            transactions.push(newTrans);
            saveFinance();
            financeForm.reset();
            document.getElementById('finDate').valueAsDate = new Date();
        });

        if (document.getElementById('resetFinanceBtn')) {
            document.getElementById('resetFinanceBtn').addEventListener('click', () => {
                if(confirm('¿Borrar todo el historial financiero?')) {
                    transactions = [];
                    saveFinance();
                }
            });
        }

        renderFinance();
        updateFinanceStats();
    }
});

// Nota: Aquí se pueden añadir interacciones del dashboard (index.html) si se requiere.
