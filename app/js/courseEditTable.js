function generateTable(dataList, headers, containerId) {

    console.log("generateTable");
    console.log(dataList, headers, containerId);

    const tableContainer = document.getElementById(containerId);
    //const existingTable = document.getElementById('courseTable');

    tableContainer.innerHTML = '';

    const table = document.createElement('table');
    table.id = 'course-table'; // Add an ID to the table for later reference

    const tableHeader = document.createElement('thead');
    const headerRow = document.createElement('tr');

    headers.forEach(headerText => {
        const headerCell = document.createElement('th');
        headerCell.textContent = headerText;
        headerRow.appendChild(headerCell);
    });


    const sectionNumberHeader = document.createElement('th');
    sectionNumberHeader.textContent = 'Sections';
    headerRow.appendChild(sectionNumberHeader);

    // Add an extra header cell for the "Actions" header
    // const actionsHeader = document.createElement('th');
    // actionsHeader.textContent = 'Edit/Delete';
    // headerRow.appendChild(actionsHeader);

    tableHeader.appendChild(headerRow);
    table.appendChild(tableHeader);

    const tableBody = document.createElement('tbody');
    dataList.forEach((data, index) => {
        //console.log(data);
        const row = document.createElement('tr');


        headers.forEach(column => {
            const cell = document.createElement('td');
            const sanitizedColumn = column.toLowerCase().replace(/[\/\s]/g, ''); // Remove spaces and "/"
            const dataKey = Object.keys(data).find(key => sanitizedColumn === key.toLowerCase());
            if (dataKey) {
                cell.textContent = data[dataKey];
            }
            row.appendChild(cell);
        });

        const sectionsCell = row.insertCell();
        const sectionsSelect = document.createElement('select');
        sectionsSelect.className = 'sectionsTotal';


        for (let i = 0; i <= 40; i++) {
            const option = document.createElement('option');
            option.value = i;
            option.textContent = i;
            sectionsSelect.appendChild(option);
        }
        
        // Set initial value from data
        sectionsSelect.value = data.sections || 0;
        
        // Add section range display (e.g., "01-07")
        const rangeDisplay = document.createElement('span');
        rangeDisplay.className = 'section-range';
        rangeDisplay.style.marginLeft = '8px';
        rangeDisplay.style.fontSize = '0.85em';
        rangeDisplay.style.color = '#666';
        if (data.sectionRange) {
            rangeDisplay.textContent = data.sectionRange;
        }
        sectionsCell.appendChild(sectionsSelect);
        sectionsCell.appendChild(rangeDisplay);

        sectionsSelect.addEventListener('change', () => {
            //get index of changed element
            console.log("Change", index);
            let courseNum = dataList[index].num;
            let oldSections = dataList[index].sections || 0;
            let newSections = parseInt(sectionsSelect.value) || 0;
            
            // Clamp to MAX_SECTIONS_PER_COURSE
            if (newSections > MAX_SECTIONS_PER_COURSE) {
                newSections = MAX_SECTIONS_PER_COURSE;
                sectionsSelect.value = newSections;
                showToast("Maximum sections per course is 40. Value clamped.", "info");
            }
            
            console.log(dataList[index].num, oldSections, "->", newSections);
            
            // Handle section count change
            if (newSections !== oldSections) {
                if (newSections > oldSections) {
                    // Increasing: append new section numbers
                    let existingSectionNumbers = dataList[index].sectionNumbers || [];
                    let newSectionNumbers = generateSectionNumbers(courseNum, newSections);
                    dataList[index].sectionNumbers = newSectionNumbers;
                } else if (newSections < oldSections) {
                    // Decreasing: check for assigned sections in the range being removed
                    let sectionNumbers = dataList[index].sectionNumbers || [];
                    let sectionsToRemove = sectionNumbers.slice(newSections); // sections being removed
                    
                    // Check if any of these sections have assigned faculty
                    currentStore.getItem('semesterData', function(err, semData) {
                        let assignedInRemoved = [];
                        if (semData && semData.currSections) {
                            for (let sn of sectionsToRemove) {
                                let section = semData.currSections.find(s => s.sectionNum === sn);
                                if (section && section.assignedFaculty) {
                                    assignedInRemoved.push({ sectionNum: sn, faculty: section.assignedFaculty });
                                }
                            }
                        }
                        
                        if (assignedInRemoved.length > 0) {
                            // Show modal asking user what to do
                            let msg = `Reducing sections from ${oldSections} to ${newSections} will affect ${assignedInRemoved.length} assigned section(s):\n`;
                            for (let a of assignedInRemoved) {
                                msg += `  ${a.sectionNum} → ${a.faculty}\n`;
                            }
                            msg += "\nUnassign these sections and continue?";
                            
                            if (confirm(msg)) {
                                // Unassign and proceed
                                currentStore.getItem('faculty', function(err, fac) {
                                    for (let f of fac) {
                                        if (f.currentCourses) {
                                            f.currentCourses = f.currentCourses.filter(cc => !sectionsToRemove.includes(cc.num));
                                        }
                                    }
                                    currentStore.setItem('faculty', fac, function(err) {
                                        if (!err) {
                                            // Remove from semesterData
                                            if (semData && semData.currSections) {
                                                semData.currSections = semData.currSections.filter(s => !sectionsToRemove.includes(s.sectionNum));
                                                currentStore.setItem('semesterData', semData);
                                            }
                                            // Update sectionNumbers and save
                                            dataList[index].sectionNumbers = sectionNumbers.slice(0, newSections);
                                            dataList[index].sections = newSections;
                                            saveData(dataList);
                                        }
                                    });
                                });
                            } else {
                                // Revert dropdown
                                sectionsSelect.value = oldSections;
                            }
                        } else {
                            // No assignments in removed sections, just truncate
                            dataList[index].sectionNumbers = sectionNumbers.slice(0, newSections);
                            dataList[index].sections = newSections;
                            saveData(dataList);
                        }
                    });
                    return; // saveData will be called after async check
                } else {
                    // newSections === 0, remove all
                    if (oldSections > 0) {
                        let sectionNumbers = dataList[index].sectionNumbers || [];
                        currentStore.getItem('semesterData', function(err, semData) {
                            let assignedInRemoved = [];
                            if (semData && semData.currSections) {
                                for (let sn of sectionNumbers) {
                                    let section = semData.currSections.find(s => s.sectionNum === sn);
                                    if (section && section.assignedFaculty) {
                                        assignedInRemoved.push({ sectionNum: sn, faculty: section.assignedFaculty });
                                    }
                                }
                            }
                            
                            if (assignedInRemoved.length > 0) {
                                let msg = `Setting sections to 0 will unassign ${assignedInRemoved.length} section(s):\n`;
                                for (let a of assignedInRemoved) {
                                    msg += `  ${a.sectionNum} → ${a.faculty}\n`;
                                }
                                msg += "\nContinue?";
                                
                                if (confirm(msg)) {
                                    currentStore.getItem('faculty', function(err, fac) {
                                        for (let f of fac) {
                                            if (f.currentCourses) {
                                                f.currentCourses = f.currentCourses.filter(cc => !sectionNumbers.includes(cc.num));
                                            }
                                        }
                                        currentStore.setItem('faculty', fac, function(err) {
                                            if (!err) {
                                                if (semData && semData.currSections) {
                                                    semData.currSections = semData.currSections.filter(s => !sectionNumbers.includes(s.sectionNum));
                                                    currentStore.setItem('semesterData', semData);
                                                }
                                                dataList[index].sectionNumbers = [];
                                                dataList[index].sections = 0;
                                                saveData(dataList);
                                            }
                                        });
                                    });
                                } else {
                                    sectionsSelect.value = oldSections;
                                }
                            } else {
                                dataList[index].sectionNumbers = [];
                                dataList[index].sections = 0;
                                saveData(dataList);
                            }
                        });
                        return;
                    }
                }
            }
            
            // Update sections count and save
            dataList[index].sections = newSections;
            saveData(dataList);
        })


        sectionsCell.appendChild(sectionsSelect);
        //console.log(sectionsSelect.value);
        sectionsSelect.value = dataList[index].sections;
        //saveData(dataList); // Save the updated data


        tableBody.appendChild(row);
    });

    table.appendChild(tableBody);
    tableContainer.appendChild(table);
    setupEditing(table, dataList);
};



///THIS IS THE SECTION WHICH MAKES THE COURSE NUMBER AND THE COURSE TITLE EDITABLE

function setupEditing(table, dataList) {
    var rows = table.getElementsByTagName('tr');
    for (var i = 0; i < rows.length; i++) {
        var cells = rows[i].getElementsByTagName('td');
        if (cells.length >= 3) {
            setupCell(cells[1], dataList);
            setupCell(cells[2], dataList);
        }
    }
    createSelects(table, dataList);
}

function setupCell(cell, dataList) {
    cell.addEventListener('click', function() {
        var cellIndex = getCellIndex(this);
        console.log('Row Index:', cellIndex.row);
        console.log('Column Index:', cellIndex.column);
        makeEditable(this, dataList, cellIndex.row, cellIndex.column);
    });
    cell.classList.add('editable');
}

function getCellIndex(cell) {
    return {
        row: cell.parentNode.rowIndex,
        column: cell.cellIndex
    };
}

function makeEditable(td, courseData, entryIndex, cellIndex) {
    if (td.querySelector('input')) {
        return; // If the cell already contains an input element, do nothing
    }

    var originalContent = td.textContent;
    let actualIndex = entryIndex - 1;

    var input = document.createElement('input');
    input.type = 'text';
    input.value = originalContent;

    td.innerHTML = '';
    td.appendChild(input);
    input.focus();

    input.addEventListener('blur', function() {
        var newContent = input.value.trim();
        let entryField = cellIndex == 1 ? "num" : "title";

        if (newContent === '') {
            td.textContent = originalContent;
            return;
        }

        if (entryField === "num") {
            newContent = newContent.toUpperCase();
            //Editing a number into one that already exists would create the duplicate that
            //addCourse() refuses, so reject it here too and keep the old number.
            if (findCourseNumberMatch(courseData, newContent, actualIndex) !== -1) {
                td.textContent = originalContent;
                showToast(duplicateCourseNumberMessage(newContent), "error");
                return;
            }
        }

        td.textContent = newContent;

        console.log("Save here ", td.textContent);

        courseData[actualIndex][entryField] = td.textContent;

        console.log(courseData[actualIndex]);
        saveData(courseData);
    });
}