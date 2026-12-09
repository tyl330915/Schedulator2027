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
        
        // Add section range display, gaps visible (e.g., "01-04, 06-10")
        const rangeDisplay = document.createElement('span');
        rangeDisplay.className = 'section-range';
        rangeDisplay.style.marginLeft = '8px';
        rangeDisplay.style.fontSize = '0.85em';
        rangeDisplay.style.color = '#666';
        rangeDisplay.textContent = compactSectionRange(data.sectionNumbers);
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
                    // Increasing: stable numbering — fill the LOWEST unused numbers first
                    // (gaps left by earlier removals), then continue past the maximum.
                    // Existing numbers are never regenerated or renumbered.
                    let existing = dataList[index].sectionNumbers || [];
                    let additions = appendSectionNumbers(courseNum, existing, newSections - oldSections);
                    //Keep the list in numeric order so positional sectionIndex stays coherent
                    //when a gap refill (e.g. 01) is appended after higher numbers.
                    dataList[index].sectionNumbers = existing.concat(additions).sort(function (a, b) {
                        return parseSectionNumber(a).sectionIndex - parseSectionNumber(b).sectionIndex;
                    });
                } else if (newSections < oldSections) {
                    // Decreasing: ask WHICH section to remove, leaving a numbering gap
                    sectionsSelect.value = oldSections; // revert until the removal is confirmed
                    removeSectionFlow(dataList, index, newSections, sectionsSelect);
                    return; // saveData happens after the modal flow completes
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
//SECTION-COUNT REDUCTION: ask the user WHICH section to remove (radio list showing each
//section and who teaches it). Stable numbering: the remaining numbers keep their values
//(a gap is left where the section was); later increases refill the lowest gap first.
//Reducing by more than one chains the modal once per removed section.
function removeSectionFlow(dataList, index, targetCount, sectionsSelect) {
    let course = dataList[index];
    currentStore.getItem('semesterData', function (err, semData) {
        let assigned = {};
        if (semData && Array.isArray(semData.currSections)) {
            semData.currSections.forEach(function (s) {
                if (s && s.sectionNum && s.assignedFaculty) {
                    assigned[s.sectionNum] = s.assignedFaculty;
                }
            });
        }

        let modal = document.getElementById('removeSectionModal');
        let listDiv = document.getElementById('removeSectionList');
        let textEl = document.getElementById('removeSectionText');
        let errEl = document.getElementById('removeSectionError');
        let yesBtn = document.getElementById('removeSectionYes');
        let noBtn = document.getElementById('removeSectionNo');
        if (!modal || !listDiv || !yesBtn || !noBtn) {
            // Markup missing: fail safe by refusing the change rather than guessing.
            showToast('Section-removal dialog is missing; count unchanged.', 'error');
            sectionsSelect.value = course.sections;
            return;
        }

        function finish() {
            modal.close();
            saveData(dataList); // rebuilds currSections (assignments preserved) and re-renders
            showToast(course.num + ' now has ' + course.sections + ' sections; remaining numbers unchanged.', 'success');
        }

        function openStep() {
            let nums = course.sectionNumbers || [];
            if (nums.length === 0 && (course.sections || 0) > 0) {
                //Drift guard: a course with sections must always have its stable numbers.
                //Never let a missing list turn a reduction into an instant zeroing.
                nums = generateSectionNumbers(course.num, Math.min(course.sections, MAX_SECTIONS_PER_COURSE));
                course.sectionNumbers = nums;
            }
            let needed = nums.length - targetCount;
            if (needed <= 0) {
                course.sections = nums.length;
                finish();
                return;
            }
            textEl.textContent = 'Reducing ' + course.num + ' to ' + targetCount +
                ' sections. Choose the section to remove (' + needed + ' more to remove):';
            errEl.textContent = '';
            listDiv.innerHTML = '';
            nums.forEach(function (sn) {
                let label = document.createElement('label');
                label.className = 'remove-section-option';
                let radio = document.createElement('input');
                radio.type = 'radio';
                radio.name = 'removeSectionChoice';
                radio.value = sn;
                label.appendChild(radio);
                label.appendChild(document.createTextNode('  ' + sn + ' — ' + (assigned[sn] ? assigned[sn] : '(unassigned)')));
                listDiv.appendChild(label);
            });

            yesBtn.onclick = function () {
                let chosen = listDiv.querySelector('input[name="removeSectionChoice"]:checked');
                if (!chosen) {
                    errEl.textContent = 'Please select a section to remove.';
                    return;
                }
                let removedNum = chosen.value;
                course.sectionNumbers = nums.filter(function (x) { return x !== removedNum; });
                course.sections = course.sectionNumbers.length;
                // The removed section must also leave any faculty member's schedule.
                killZeroSections([removedNum]);
                openStep(); // chain until the target count is reached, then save once
            };
            noBtn.onclick = function () {
                modal.close();
                sectionsSelect.value = course.sections; // nothing changed
            };
            modal.showModal();
        }

        openStep();
    });
}
