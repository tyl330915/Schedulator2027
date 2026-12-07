//THE ONE PARAMETERIZED WEEK-GRID COMPONENT.
//Used by BOTH scheduleIndividuals.html and weekGrid.html so the <td> markup is no longer
//hand-duplicated. Options:
//  tableId        id for the generated <table>
//  showCounters   render the <div class="tdNum"> counters (week grid only)
//  chartInW230    put the Chart.js canvas inside the W 2:30 PM cell (week grid); otherwise black
//  dayHeaders     array of five column header labels

function buildWeekGrid(opts) {
    opts = opts || {};
    let tableId = opts.tableId || 'dayTable';
    let showCounters = opts.showCounters !== false;
    let chartInW230 = !!opts.chartInW230;
    let dayHeaders = opts.dayHeaders || ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'];

    const black = 'rgb(53, 53, 53)';
    const secondary = '#ffe6cc';

    //Expected order: first-day cells (white), then secondary cells (#ffe6cc), then special cells.
    //This mirrors the id/class/color contract used by parseTime.js, colorGoodAndBadTimes.js,
    //weekTimeCount.js and the drag-and-drop handlers.
    const rows = [
        {
            label: '<div>8:30</div><div>(W9:00)</div>',
            cells: [
                { id: 'M 8:30 AM', bg: '#ffffff' },
                { id: 'T 8:30 AM', bg: '#ffffff' },
                { id: 'W 9:00 AM', bg: '#ffffff' },
                { id: 'TH 8:30 AM', bg: secondary },
                { id: 'F 8:30 AM', bg: secondary }
            ]
        },
        {
            label: '10:00',
            cells: [
                { id: 'M 10:00 AM', bg: '#ffffff' },
                { id: 'T 10:00 AM', bg: '#ffffff' },
                { id: 'W 10:30 AM', bg: secondary, drop: false },
                { id: 'TH 10:00 AM', bg: secondary },
                { id: 'F 10:00 AM', bg: secondary }
            ]
        },
        {
            label: '<div>11:30</div><div>(W12:15)</div>',
            cells: [
                { id: 'M 11:30 AM', bg: '#ffffff' },
                { id: 'T 11:30 AM', bg: '#ffffff' },
                { id: 'W 12:15 PM', bg: '#ffffff' },
                { id: 'TH 11:30 AM', bg: secondary },
                { id: 'F 11:30 AM', bg: secondary }
            ]
        },
        {
            label: '1:00',
            cells: [
                { id: 'M 1:00 PM', bg: '#ffffff' },
                { id: 'T 1:00 PM', bg: '#ffffff' },
                { id: 'W 1:45 PM', bg: secondary, drop: false },
                { id: 'TH 1:00 PM', bg: secondary },
                { id: 'F 1:00 PM', bg: secondary }
            ]
        },
        {
            label: '2:30',
            cells: [
                { id: 'M 2:30 PM', bg: '#ffffff' },
                { id: 'T 2:30 PM', bg: '#ffffff' },
                { id: 'W 2:30 PM', bg: chartInW230 ? '#ffffff' : black, chart: chartInW230, counter: 'none', drop: false },
                { id: 'TH 2:30 PM', bg: secondary },
                { id: 'F 2:30 PM', bg: secondary }
            ]
        },
        {
            label: '4:00',
            cells: [
                { id: 'M 4:00 PM', bg: '#ffffff' },
                { id: 'T 4:00 PM', bg: '#ffffff' },
                { id: 'W 4:00 PM', bg: black, counter: 'none', drop: false },
                { id: 'TH 4:00 PM', bg: secondary },
                { id: 'F 4:00 PM', bg: secondary }
            ]
        },
        {
            label: '5:30',
            cells: [
                { id: 'M 5:30 PM', bg: '#ffffff' },
                { id: 'T 5:30 PM', bg: '#ffffff' },
                { id: 'W 5:30 PM', bg: '#ffffff' },
                { id: 'TH 5:30 PM', bg: '#ffffff' },
                { id: 'F 5:30 PM', bg: black, counter: 'none', drop: false }
            ]
        },
        {
            label: '7:00',
            cells: [
                { id: 'M 7:00 PM', bg: '#ffffff' },
                { id: 'T 7:00 PM', bg: '#ffffff' },
                { id: 'W 7:00 PM', bg: '#ffffff' },
                { id: 'TH 7:00 PM', bg: secondary },
                { id: 'F 7:00 PM', bg: black, counter: 'none', drop: false }
            ]
        }
    ];

    //A <colgroup> plus table-layout:fixed (set in the page CSS) gives every day column the same
    //width regardless of its contents, so one wide cell (e.g. the W 2:30 chart) can't stretch
    //its own column and skew the whole grid.
    let html = '<table id="' + tableId + '" class="table-bordered">';
    html += '<colgroup><col class="timeCol">';
    for (let d = 0; d < dayHeaders.length; d++) {
        html += '<col class="dayCol">';
    }
    html += '</colgroup>';
    html += '<tr><th>Time</th>';
    for (let d = 0; d < dayHeaders.length; d++) {
        html += '<th>' + dayHeaders[d] + '</th>';
    }
    html += '</tr>';

    for (let r = 0; r < rows.length; r++) {
        html += '<tr><th>' + rows[r].label + '</th>';
        for (let c = 0; c < rows[r].cells.length; c++) {
            let cell = rows[r].cells[c];
            let parts = cell.id.split(" ");
            let counterId = parts[0] + parts[1].split(":")[0];

            //Background comes from a class backed by a theme variable (base.css), so the
            //same grid renders correctly in both light and dark mode.
            let bclass = 'cell-white';
            if (cell.bg === '#ffe6cc') {
                bclass = 'cell-secondary';
            } else if (cell.bg !== '#ffffff') {
                bclass = 'cell-black';
            }

            let cellHtml = '<td id="' + cell.id + '" class="dayCell ' + bclass + '"';
            if (cell.drop !== false) {
                cellHtml += ' ondrop="drop(this, event)" ondragenter="return false" ondragover="return false"';
            }
            cellHtml += '>';

            if (cell.chart) {
                cellHtml += '<div id="graphDiv"><canvas id="chartContainer"></canvas></div>';
            } else if (showCounters && cell.counter !== 'none') {
                cellHtml += '<div class="tdNum" id="' + counterId + '"></div>';
            }
            cellHtml += '</td>';
            html += cellHtml;
        }
        html += '</tr>';
    }
    html += '</table>';

    return html;
}

//Auto-build whichever grid is present on the current page.
document.addEventListener('DOMContentLoaded', function() {
    let weekTarget = document.getElementById('jsWeekGrid');
    if (weekTarget) {
        weekTarget.innerHTML = buildWeekGrid({
            tableId: 'dayTable',
            showCounters: true,
            chartInW230: true,
            dayHeaders: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY']
        });
    }

    let singleTarget = document.getElementById('jsSingleGrid');
    if (singleTarget) {
        singleTarget.innerHTML = buildWeekGrid({
            tableId: 'daysTable',
            showCounters: false,
            chartInW230: false,
            dayHeaders: ['MON', 'TUE', 'WED', 'THU', 'FRI']
        });
    }
});