function createSelects(table, data) {

    //var rows = table.getElementsByTagName('tr');

    const divCells = table.querySelectorAll("tr td:nth-child(1)");
    const locCells = table.querySelectorAll("tr td:nth-child(4)");
    const methCells = table.querySelectorAll("tr td:nth-child(5)");
    const semCells = table.querySelectorAll("tr td:nth-child(6)");

    ////DIVISION DROPDOWN
    divCells.forEach(divCell => {
        divCell.addEventListener("click", function(event) {
            event.preventDefault()
            let dataRow = getCellIndex(divCell).row - 1;

            const divInput = document.createElement('select');
            divInput.innerHTML =
                `<option value = "AAO">AAO</option>
                <option value="BUS">BUS</option>
    <option value="CCM">CCM</option>  
    <option value="COR">COR</option>
    <option value="EHS">EHS</option>
    <option value="ITS">ITS</option>`;

            //Start on the cell's current value (fall back to the first option when blank),
            //so merely opening the dropdown does NOT silently save the first option.
            divInput.value = (data[dataRow] && data[dataRow].div) || divInput.options[0].value;
            if (divInput.value !== (data[dataRow] && data[dataRow].div)) {
                //The current value is not one of the options; keep it visible rather than
                //forcing a wrong value onto the record before the user has chosen.
                divInput.selectedIndex = divInput.options.length ? -1 : 0;
            }

            divCell.innerHTML = "";
            divCell.appendChild(divInput);

            divInput.focus();

            //Save on change only — the open click must not modify the record.
            divInput.addEventListener("change", function() {
                console.log("Datarow ", dataRow);

                divCell.textContent = divInput.value;
                data[dataRow].div = divInput.value;
                saveData(data);
            });
        });
    });

    ////LOCATION DROPDOWN
    locCells.forEach(locCell => {
        locCell.addEventListener("click", function(event) {
            event.preventDefault()
            let dataRow = getCellIndex(locCell).row - 1;

            const locInput = document.createElement('select');
            locInput.innerHTML =
                `<option value="General Classroom">General Classroom</option><option value="DBL">DBL</option><option value="FLD">FLD</option><option value="MONT">MONT</option><option value="OFF">OFF</option><option value="OL">OL</option><option value="HYBRD">HYBRD</option>`;

            //Start on the cell's current value so merely opening the dropdown does not save a default.
            locInput.value = (data[dataRow] && data[dataRow].loc) || locInput.options[0].value;
            if (locInput.value !== (data[dataRow] && data[dataRow].loc)) {
                locInput.selectedIndex = locInput.options.length ? -1 : 0;
            }

            locCell.innerHTML = "";
            locCell.appendChild(locInput);

            locInput.focus();

            //Save on change only — the open click must not modify the record.
            locInput.addEventListener("change", function() {
                console.log("Datarow ", dataRow);

                locCell.textContent = locInput.value;
                data[dataRow].loc = locInput.value;
                saveData(data);
            });
        });
    });

    ////METHOD DROPDOWN

    methCells.forEach(methCell => {
        methCell.addEventListener("click", function(event) {
            event.preventDefault();
            let dataRow = getCellIndex(methCell).row - 1;

            const methInput = document.createElement('select');
            methInput.innerHTML =
                `<option value="STN">STN</option>
            <option value="IND">IND</option>
            <option value="LAB">LAB</option>
            <option value="FLD">FLD</option>
            <option value="STU">STU</option>
            <option value="ONL">ONL</option>
            <option value="ONLSY">ONLSY</option>
            <option value="HYB">HYB</option>`;

            //Start on the cell's current value so merely opening the dropdown does not save a default.
            methInput.value = (data[dataRow] && data[dataRow].method) || methInput.options[0].value;
            if (methInput.value !== (data[dataRow] && data[dataRow].method)) {
                methInput.selectedIndex = methInput.options.length ? -1 : 0;
            }

            methCell.innerHTML = "";
            methCell.appendChild(methInput);

            methInput.focus();

            //Save on change only — the open click must not modify the record.
            methInput.addEventListener("change", function() {
                console.log("Datarow ", dataRow);

                methCell.textContent = methInput.value;
                data[dataRow].method = methInput.value;
                saveData(data);
            });
        });
    });

    ////SEMESTER DROPDOWN

    semCells.forEach(semCell => {
        semCell.addEventListener("click", function(event) {
            event.preventDefault();
            let dataRow = getCellIndex(semCell).row - 1;

            const semInput = document.createElement('select');
            semInput.innerHTML =
                `<option value="FA">FA</option>
          <option value="SP">SP</option>
          <option value="SU">SU</option>`;

            //Start on the cell's current value so merely opening the dropdown does not save a default.
            semInput.value = (data[dataRow] && data[dataRow].sem) || semInput.options[0].value;
            if (semInput.value !== (data[dataRow] && data[dataRow].sem)) {
                semInput.selectedIndex = semInput.options.length ? -1 : 0;
            }

            semCell.innerHTML = "";
            semCell.appendChild(semInput);

            semInput.focus();

            //Save on change only — the open click must not modify the record.
            semInput.addEventListener("change", function() {
                console.log("Datarow ", dataRow);

                semCell.textContent = semInput.value;
                data[dataRow].sem = semInput.value;
                saveData(data);
            });
        });
    });

};

function generateDeleteSelect(csData) {
    console.log("deleteSelect");

    let delSel = document.getElementById("deleteSelect");
    delSel.innerHTML = "";

    // Create the first "Choose a course" option
    let firstOpt = document.createElement("option");
    firstOpt.value = ""; // Empty value so it won't be selected by default
    firstOpt.textContent = "Choose a course";
    delSel.appendChild(firstOpt);

    for (var i = 0; i < csData.length; i++) {
        let opt = document.createElement("option");
        opt.value = i; // Or csData[i].num, depending on your needs
        opt.textContent = csData[i].num + ": " + csData[i].title;
        delSel.appendChild(opt);
    }
}