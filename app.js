// ========================================
// State Management
// ========================================
const state = {
    currentSheet: null,
    data: [],
    headers: [],
    secondaryData: [], // Data from 2nd (rent) sheet
    isLoading: false,
    lastUpdated: null,
    abortController: null
};

// ========================================
// DOM Elements
// ========================================
const elements = {
    monthScroll: document.getElementById('monthScroll'),
    tableHeader: document.getElementById('tableHeader'),
    tableBody: document.getElementById('tableBody'),
    loadingOverlay: document.getElementById('loadingOverlay'),
    searchInput: document.getElementById('searchInput'),
    totalMeals: document.getElementById('totalMeals'),
    totalMembers: document.getElementById('totalMembers'),
    totalBazar: document.getElementById('totalBazar'),
    mealRate: document.getElementById('mealRate'),
    membersGrid: document.getElementById('membersGrid'),
    lastUpdated: document.getElementById('lastUpdated'),
    syncIndicator: document.getElementById('syncIndicator'),
    refreshBtn: document.getElementById('refreshBtn')
};

// ========================================
// Initialize App
// ========================================
function init() {
    renderMonthButtons();
    setupEventListeners();
    checkAuthState();
    registerServiceWorker();

    // Find current month or use latest sheet
    const currentMonthSheet = findCurrentMonthSheet();
    selectSheet(currentMonthSheet);

    // Start auto-refresh (skip while tab is hidden)
    setInterval(() => {
        if (!document.hidden) {
            fetchData(false);
        }
    }, CONFIG.refreshInterval);
}

// ========================================
// Authentication State Management
// ========================================
function checkAuthState() {
    const member = getCurrentMember();
    const userProfile = document.getElementById('userProfile');
    const signinLink = document.getElementById('signinLink');
    const userAvatar = document.getElementById('userAvatar');
    const userName = document.getElementById('userName');

    if (member && member.name) {
        userProfile.style.display = 'flex';
        signinLink.style.display = 'none';
        userAvatar.textContent = member.name.charAt(0).toUpperCase();
        userName.textContent = member.name;
    } else {
        userProfile.style.display = 'none';
        signinLink.style.display = 'flex';
    }
}

function signOut() {
    localStorage.removeItem('currentMember');
    window.location.href = 'signup.html';
}

function getCurrentMember() {
    const savedMember = localStorage.getItem('currentMember');
    if (!savedMember) return null;

    try {
        const parsed = JSON.parse(savedMember);
        if (parsed && typeof parsed.name === 'string' && typeof parsed.index === 'number') {
            return parsed;
        }
    } catch (e) {
        // Ignore malformed localStorage entry
    }

    localStorage.removeItem('currentMember');
    return null;
}

// ========================================
// Render Month Buttons
// ========================================
function renderMonthButtons() {
    elements.monthScroll.innerHTML = CONFIG.sheets.map(sheet => `
        <button class="month-btn" type="button" data-name="${escapeHtml(sheet.name)}">
            ${escapeHtml(sheet.name)}
        </button>
    `).join('');
}

// ========================================
// Setup Event Listeners
// ========================================
function setupEventListeners() {
    // Month button clicks
    elements.monthScroll.addEventListener('click', (e) => {
        const btn = e.target.closest('.month-btn');
        if (!btn) return;

        const name = btn.dataset.name;
        const sheet = CONFIG.sheets.find(s => s.name === name);
        if (sheet && (!state.currentSheet || sheet.name !== state.currentSheet.name)) {
            selectSheet(sheet);
        }
    });

    // Search input
    elements.searchInput.addEventListener('input', debounce(filterTable, 300));
}

// ========================================
// Select Sheet
// ========================================
function selectSheet(sheet) {
    state.currentSheet = sheet;

    // Update active button
    document.querySelectorAll('.month-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.name === sheet.name);
    });

    // Scroll active button into view
    const activeBtn = document.querySelector('.month-btn.active');
    if (activeBtn) {
        activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }

    // Force-fetch data for the newly selected sheet
    fetchData(true);
}

// ========================================
// Fetch Data from Google Sheets
// ========================================
async function fetchData(force = true) {
    if (!state.currentSheet) return;
    if (!force && state.isLoading) return;

    // Abort any previous in-flight request when forcing a new fetch
    if (state.abortController) {
        state.abortController.abort();
    }
    const controller = new AbortController();
    state.abortController = controller;

    state.isLoading = true;
    showLoading(true);
    elements.refreshBtn.classList.add('spinning');

    try {
        const url = buildSheetCsvUrl(CONFIG.mealSpreadsheetId, state.currentSheet.name);
        const response = await fetch(url, { signal: controller.signal });

        if (!response.ok) {
            throw new Error(`Failed to fetch data (${response.status})`);
        }

        const csvText = await response.text();
        const { headers, data } = parseCSV(csvText);

        state.headers = headers;
        state.data = data;
        state.lastUpdated = new Date();

        // Fetch secondary rent sheet data in parallel-safe manner
        await fetchSecondarySheetData(controller.signal);

        renderTable();
        updateStats();
        renderMemberDashboards();
        updateLastUpdated();
    } catch (error) {
        if (error.name === 'AbortError') {
            return;
        }
        console.error('Error fetching data:', error);
        showError('Failed to load data. Please check your internet connection.');
    } finally {
        // Only clear loading state if this request is still the active one
        if (state.abortController === controller) {
            state.abortController = null;
            state.isLoading = false;
            showLoading(false);
            elements.refreshBtn.classList.remove('spinning');
        }
    }
}

// ========================================
// Fetch Secondary Sheet Data
// ========================================
async function fetchSecondarySheetData(signal) {
    try {
        const currentSheetName = state.currentSheet ? state.currentSheet.name : null;
        if (!currentSheetName) {
            state.secondaryData = [];
            return;
        }

        const nextMonthSheetName = getNextMonthSheetName(currentSheetName);
        if (!nextMonthSheetName) {
            console.warn('Could not calculate next month for:', currentSheetName);
            state.secondaryData = [];
            return;
        }

        const url = buildSheetCsvUrl(CONFIG.rentSpreadsheetId, nextMonthSheetName);
        const response = await fetch(url, { signal });

        if (!response.ok) {
            console.warn('Failed to fetch rent data for:', nextMonthSheetName);
            state.secondaryData = [];
            return;
        }

        const csvText = await response.text();
        const { data } = parseCSV(csvText);
        state.secondaryData = data;
    } catch (error) {
        if (error.name === 'AbortError') {
            throw error;
        }
        console.warn('Error fetching secondary sheet data:', error);
        state.secondaryData = [];
    }
}

// ========================================
// Get Next Month Sheet Name
// ========================================
function getNextMonthSheetName(currentSheetName) {
    const parts = currentSheetName.split(' ');
    const monthName = parts[0];
    const year = parts[1] || '';

    const currentIndex = CONFIG.monthOrder.indexOf(monthName);
    if (currentIndex === -1) return null;

    const nextIndex = (currentIndex + 1) % 12;
    const nextMonth = CONFIG.monthOrder[nextIndex];

    // Handle year rollover (December -> January increments year)
    let nextYear = year;
    if (currentIndex === 11 && year) {
        nextYear = (parseInt(year, 10) + 1).toString();
    }

    return nextYear ? `${nextMonth} ${nextYear}` : nextMonth;
}

// ========================================
// Render Table
// ========================================
function renderTable() {
    elements.tableHeader.innerHTML = state.headers.map((header, index) => `
        <th>${escapeHtml(header) || `Column ${index + 1}`}</th>
    `).join('');

    // Re-apply active search filter if any
    filterTable();
}

// ========================================
// Render Table Body
// ========================================
function renderTableBody(data) {
    if (data.length === 0) {
        elements.tableBody.innerHTML = `
            <tr>
                <td colspan="${state.headers.length || 1}" class="no-data">
                    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <path d="M9 17H15M9 13H15M9 9H10M13 3H8.2C7.0799 3 6.51984 3 6.09202 3.21799C5.71569 3.40973 5.40973 3.71569 5.21799 4.09202C5 4.51984 5 5.0799 5 6.2V17.8C5 18.9201 5 19.4802 5.21799 19.908C5.40973 20.2843 5.71569 20.5903 6.09202 20.782C6.51984 21 7.0799 21 8.2 21H15.8C16.9201 21 17.4802 21 17.908 20.782C18.2843 20.5903 18.5903 20.2843 18.782 19.908C19 19.4802 19 18.9201 19 17.8V9M13 3L19 9M13 3V7.4C13 7.96005 13 8.24008 13.109 8.45399C13.2049 8.64215 13.3578 8.79513 13.546 8.89101C13.7599 9 14.0399 9 14.6 9H19" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                    <p>No data available for this month</p>
                </td>
            </tr>
        `;
        return;
    }

    elements.tableBody.innerHTML = data.map(row => `
        <tr>
            ${row.map(cell => `<td>${escapeHtml(cell)}</td>`).join('')}
        </tr>
    `).join('');
}

// ========================================
// Filter Table
// ========================================
function filterTable() {
    const searchTerm = elements.searchInput.value.toLowerCase().trim();

    if (!searchTerm) {
        renderTableBody(state.data);
        return;
    }

    const filteredData = state.data.filter(row =>
        row.some(cell => cell.toLowerCase().includes(searchTerm))
    );

    renderTableBody(filteredData);
}

// ========================================
// Helper: Safe Numeric Cell Read
// ========================================
function getNumericCell(rows, rowIndex, colIndex) {
    if (!rows || rowIndex < 0 || rowIndex >= rows.length || !rows[rowIndex]) {
        return 0;
    }
    const num = parseFloat(rows[rowIndex][colIndex]);
    return Number.isFinite(num) ? num : 0;
}

// ========================================
// Update Stats
// ========================================
function updateStats() {
    const dataRows = state.data;

    // Members are in rows 2-7 (index 0-5 in data array since header is row 1)
    const memberRows = dataRows.slice(0, 6).filter(row => row[0] && row[0].trim());
    const members = memberRows.length;

    // Total Meal from cell AG8 (row index 6, col index 32)
    const totalMeals = getNumericCell(dataRows, 6, 32);

    // Total Bazar from cell AG9 (row index 7, col index 32)
    const totalBazar = getNumericCell(dataRows, 7, 32);

    // Calculate Meal Rate precisely; fall back to AG10 (row index 8, col index 32)
    const mealRate = totalMeals > 0
        ? totalBazar / totalMeals
        : getNumericCell(dataRows, 8, 32);

    animateNumber(elements.totalMembers, members);
    animateNumber(elements.totalMeals, totalMeals);
    animateNumber(elements.totalBazar, totalBazar);
    elements.mealRate.textContent = mealRate.toFixed(2);
}

// ========================================
// Render Member Dashboards
// ========================================
function renderMemberDashboards() {
    const dataRows = state.data;
    const baseMemberRows = dataRows.slice(0, 6);

    const currentMember = getCurrentMember();
    const isAdmin = currentMember && currentMember.index === CONFIG.adminMemberIndex;

    // Build list of { index, row } preserving original sheet row index
    const visibleMembers = baseMemberRows
        .map((row, index) => ({ index, row }))
        .filter(({ index, row }) => {
            if (!row[0] || !row[0].trim()) return false;
            if (currentMember && !isAdmin) {
                return index === currentMember.index;
            }
            return true;
        });

    if (visibleMembers.length === 0) {
        elements.membersGrid.innerHTML = '';
        return;
    }

    const memberCards = visibleMembers.map(({ index, row }) => {
        const name = row[0].trim() || `Member ${index + 1}`;
        const initial = name.charAt(0).toUpperCase();
        const gradient = MEMBER_GRADIENTS[index % MEMBER_GRADIENTS.length];

        // Column AG = 32, AH = 33, AI = 34
        const totalMeal = parseFloat(row[32]) || 0;
        const maidBill = parseFloat(row[33]) || 0;
        const extraExpenses = parseFloat(row[34]) || 0;

        // Rows 12-17 in sheet -> indices 10-15 in dataRows
        const paymentRowIndex = 10 + index;
        const memberBazar = getNumericCell(dataRows, paymentRowIndex, 32);
        const maidPaid = getNumericCell(dataRows, paymentRowIndex, 33);
        const extraPaid = getNumericCell(dataRows, paymentRowIndex, 34);

        // Rows 20-25 in sheet -> indices 18-23 in dataRows
        const depositRowIndex = 18 + index;
        const baseDeposit = getNumericCell(dataRows, depositRowIndex, 32);
        const due = getNumericCell(dataRows, depositRowIndex, 34);

        const deposit = baseDeposit + maidPaid + extraPaid;
        const totalCost = memberBazar + maidBill + extraExpenses;
        const rentDue = getSecondarySheetValue(index);
        const isCurrentUser = currentMember && currentMember.index === index;

        return `
            <div class="member-card${isCurrentUser ? ' current-user' : ''}" style="--card-gradient: ${gradient}">
                <div class="member-header">
                    <div class="member-avatar" style="background: ${gradient}">${escapeHtml(initial)}</div>
                    <div class="member-name">${escapeHtml(name)}</div>
                </div>
                <div class="member-stats">
                    <div class="member-stat">
                        <span class="member-stat-label">Total Meal</span>
                        <span class="member-stat-value">${totalMeal}</span>
                    </div>
                    <div class="member-stat">
                        <span class="member-stat-label">Meal Cost</span>
                        <span class="member-stat-value">৳${Math.round(memberBazar)}</span>
                    </div>
                    <div class="member-stat">
                        <span class="member-stat-label">Maid Bill</span>
                        <span class="member-stat-value">৳${maidBill}</span>
                    </div>
                    <div class="member-stat">
                        <span class="member-stat-label">Extra Expenses</span>
                        <span class="member-stat-value">৳${extraExpenses}</span>
                    </div>
                    <div class="member-stat">
                        <span class="member-stat-label">Total Cost</span>
                        <span class="member-stat-value">৳${Math.round(totalCost)}</span>
                    </div>
                    <div class="member-stat">
                        <span class="member-stat-label">Deposit</span>
                        <span class="member-stat-value">৳${deposit}</span>
                    </div>
                    <div class="member-stat">
                        <span class="member-stat-label">Due</span>
                        <span class="member-stat-value">৳${due}</span>
                    </div>
                    <div class="member-stat secondary-data">
                        <span class="member-stat-label">House Rent Due</span>
                        <span class="member-stat-value">৳${rentDue}</span>
                    </div>
                    <div class="member-stat highlight">
                        <span class="member-stat-label">Total Due</span>
                        <span class="member-stat-value">৳${due + rentDue}</span>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    elements.membersGrid.innerHTML = memberCards;
}

// ========================================
// Animate Number
// ========================================
function animateNumber(element, targetValue) {
    const duration = 500;
    const startValue = parseInt(element.textContent, 10) || 0;
    const startTime = performance.now();

    function update(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);

        const easeOut = 1 - Math.pow(1 - progress, 3);
        const currentValue = Math.round(startValue + (targetValue - startValue) * easeOut);

        element.textContent = currentValue;

        if (progress < 1) {
            requestAnimationFrame(update);
        }
    }

    requestAnimationFrame(update);
}

// ========================================
// Update Last Updated Time
// ========================================
function updateLastUpdated() {
    if (state.lastUpdated) {
        const time = state.lastUpdated.toLocaleTimeString();
        elements.lastUpdated.textContent = `Last updated: ${time}`;
    }
}

// ========================================
// Show Loading
// ========================================
function showLoading(show) {
    elements.loadingOverlay.classList.toggle('hidden', !show);
}

// ========================================
// Show Error
// ========================================
function showError(message) {
    elements.tableBody.innerHTML = `
        <tr>
            <td colspan="${state.headers.length || 5}" class="no-data">
                <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M12 8V12M12 16H12.01M22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12Z" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                </svg>
                <p>${escapeHtml(message)}</p>
            </td>
        </tr>
    `;
}

// ========================================
// Get Secondary Sheet Value for Member
// ========================================
function getSecondarySheetValue(memberIndex) {
    const rowNum = CONFIG.memberSecondaryRows[memberIndex];
    if (!rowNum) return 0;

    // Row 2 = index 0 in data array (row 1 is header)
    const dataIndex = rowNum - 2;
    // Column F = index 5
    const value = getNumericCell(state.secondaryData, dataIndex, 5);
    return Math.round(value);
}

// ========================================
// Utility: Debounce
// ========================================
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => func(...args), wait);
    };
}

// ========================================
// Initialize on DOM Load
// ========================================
document.addEventListener('DOMContentLoaded', init);
