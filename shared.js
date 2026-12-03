// ========================================
// Shared Configuration & Utilities
// ========================================
const CONFIG = {
    // Meal spreadsheet (using sheet names instead of GIDs)
    mealSpreadsheetId: '1jExZaOhBUOKdWfsKlCCPqVeF0ArmTw528-LceOzv1uw',
    sheets: [
        { name: 'July' },
        { name: 'August' },
        { name: 'September' },
        { name: 'October' },
        { name: 'November' },
        { name: 'December' },
        { name: 'January 25' },
        { name: 'February 25' },
        { name: 'March 25' },
        { name: 'April 25' },
        { name: 'May 25' },
        { name: 'June 25' },
        { name: 'July 25' },
        { name: 'August 25' },
        { name: 'September 25' },
        { name: 'October 25' },
        { name: 'November 25' },
        { name: 'December 25' },
        { name: 'January 26' },
        { name: 'February 26' },
        { name: 'March 26' },
        { name: 'April 26' },
        { name: 'May 26' },
        { name: 'Jun 26' },
        { name: 'July 26' },
        { name: 'August 26' },
        { name: 'September 26' },
        { name: 'October 26' },
        { name: 'November 26' },
        { name: 'December 26' }
    ],
    // Rent spreadsheet configuration
    rentSpreadsheetId: '1i15D1p3b-WgGrvkS9fLb9LeaE3hUvWGPewHYN6VoD8A',
    // Month order for calculating "next month" rent sheet
    monthOrder: [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
    ],
    // Mapping: member index -> row number in rent sheet (1-indexed, F column)
    memberSecondaryRows: {
        0: 4, // ফিরোজ কাকা -> Row 4
        1: 3, // আতিক ভাই -> Row 3
        2: 2, // আকিব ভাই -> Row 2
        3: 8, // আরমান -> Row 8
        4: 7, // ফারহান ভাই -> Row 7
        5: 6  // মুন্না ভাই -> Row 6
    },
    adminMemberIndex: 3, // আরমান
    refreshInterval: 30000 // 30 seconds auto-refresh
};

const MEMBER_GRADIENTS = [
    'linear-gradient(135deg, #6366f1, #8b5cf6)',
    'linear-gradient(135deg, #ec4899, #f43f5e)',
    'linear-gradient(135deg, #06b6d4, #0891b2)',
    'linear-gradient(135deg, #10b981, #059669)',
    'linear-gradient(135deg, #f59e0b, #d97706)',
    'linear-gradient(135deg, #8b5cf6, #7c3aed)'
];

/**
 * Build Google Sheets CSV export URL for a given spreadsheet and sheet name.
 */
function buildSheetCsvUrl(spreadsheetId, sheetName) {
    const encodedSheet = encodeURIComponent(sheetName);
    return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv&sheet=${encodedSheet}&_=${Date.now()}`;
}

/**
 * Find the sheet matching the current month and year, or fall back to the latest sheet.
 */
function findCurrentMonthSheet() {
    const now = new Date();
    const currentMonth = CONFIG.monthOrder[now.getMonth()];
    const year = now.getFullYear().toString().slice(-2);

    // Match exact "<Month> <YY>" first
    const exactMatch = CONFIG.sheets.find(s => s.name === `${currentMonth} ${year}`);
    if (exactMatch) {
        return exactMatch;
    }

    // Only match bare month name (2024 sheets) if the current year is 2024
    if (now.getFullYear() === 2024) {
        const bareMatch = CONFIG.sheets.find(s => s.name === currentMonth);
        if (bareMatch) {
            return bareMatch;
        }
    }

    // Default to most recent sheet
    return CONFIG.sheets[CONFIG.sheets.length - 1];
}

/**
 * Parse a single CSV line, handling quoted fields and escaped quotes ("").
 */
function parseCSVLine(line) {
    const result = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const char = line[i];

        if (char === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (char === ',' && !inQuotes) {
            result.push(current.trim());
            current = '';
        } else {
            current += char;
        }
    }

    result.push(current.trim());
    return result;
}

/**
 * Parse CSV text into headers and non-empty data rows.
 */
function parseCSV(csvText) {
    const trimmed = csvText.trim();
    if (!trimmed) {
        return { headers: [], data: [] };
    }

    const lines = trimmed.split(/\r?\n/);
    const headers = parseCSVLine(lines[0]);
    const data = [];

    for (let i = 1; i < lines.length; i++) {
        const values = parseCSVLine(lines[i]);
        if (values.some(v => v.trim())) {
            data.push(values);
        }
    }

    return { headers, data };
}

/**
 * Escape HTML special characters to prevent XSS.
 */
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = String(text);
    return div.innerHTML;
}

/**
 * Register the PWA service worker on window load.
 */
function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('./sw.js')
                .then((registration) => {
                    console.log('SW registered:', registration.scope);
                })
                .catch((error) => {
                    console.log('SW registration failed:', error);
                });
        });
    }
}
