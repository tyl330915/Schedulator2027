console.log("weekTimeCount");
//COUNTS THE NUMBER OF PRIMARY CLASSES IN EACH TIME, AND DISPLAYS COUNT IN TOP RIGHT CORNER OF CELL
//console.log(document.getElementsByClassName("tdNum"));
//console.log(document.getElementsByClassName("tdNum")[0]);
//console.log(document.getElementById("M8"));

function displayCurrTarget() {

    currentStore.getItem('semesterData', function(err, semDat) {
        //console.log(semDat);
        let counter = document.getElementById("targNum");
        if (!counter || !semDat) { return; }
        counter.value = semDat.registrarMaxPerTimePeriod || 5;
        displayTimeCount(counter.value);
    });

};

function getTimeCount() {
    let tc = document.getElementById("targNum").value;
    //console.log(tc);
    currentStore.getItem('semesterData', function(err, semData) {
        if (!semData) { return; }
        semData.registrarMaxPerTimePeriod = tc;

        currentStore.setItem('semesterData', semData, function(err, sd) {
            displayTimeCount(tc)
        })
    });
};

function displayTimeCount(targCount) {

    targCount = parseInt(targCount);
    if (isNaN(targCount)) { targCount = 5; }
    let tableCells = document.getElementsByClassName("dayCell");
    //console.log(tableCells[1].id);
    let cellID;

    for (var i = 0; i < tableCells.length; i++) {
        cellID = tableCells[i].id;
        if (!cellID) { continue; }
        let cellTime = cellID.split(" ")[0] + cellID.split(" ")[1].split(":")[0];
        //console.log(cellID, cellTime);

        let primaryCount = 0;
        let children = tableCells[i].children;

        for (var j = 0; j < children.length; j++) {
            let drag = children[j];
            if (drag.id) {
                let thisClass = drag.getAttribute("class") || "";
                //THERE ARE TEXT NODES LURKING IN EACH DAY PART, SO SHOW DRAGGERS AND SISTERS ONLY
                if (thisClass === "dragger" || thisClass === "sisterDragger" || thisClass === "hybridDragger") {
                    primaryCount++;
                }
            }
        };

        let counterEl = document.getElementById(cellTime);
        if (!counterEl) { continue; }

        counterEl.textContent = primaryCount;

        if (primaryCount === targCount) {
            counterEl.style.color = "lightgreen";
            counterEl.style.backgroundColor = "black";
        };

        if (primaryCount > targCount) {
            counterEl.style.color = "white";
            counterEl.style.backgroundColor = "red";
            counterEl.style.fontWeight = "bold";
        };
        if (primaryCount < targCount) {
            counterEl.style.color = "yellow";
            counterEl.style.backgroundColor = "black";
        };
    };
    ///checkForDuplicateTimes();
    highlightDuplicateDraggers("dayTable");
    setDraggerBorders();
};