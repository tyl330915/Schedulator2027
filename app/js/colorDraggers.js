// Color a dragger's background. The pastel backgrounds are light, so dragger
// text must be dark even in dark mode (base.css forces color:#111 on draggers).
// Sister "ghost" draggers are dimmed with opacity in LIGHT mode only; in dark
// mode dimming would darken both the pastel and the text over a dark cell and
// make them unreadable, so they are left solid.
function isDarkMode() {
    try {
        return document.documentElement.getAttribute('data-theme') === 'dark';
    } catch (e) {
        return false;
    }
}

function sisterOpacity() {
    return isDarkMode() ? '1' : '0.5';
}

// Dragger text is forced to a dark color inline so it stays readable on the light
// pastel even if a stale/cached stylesheet strips the .dragger color rule.
// Sister draggers (the second of a double class) get a distinct GRAY in dark mode —
// light mode shows this via 0.5 opacity, but dark mode keeps full opacity for
// legibility, so gray text supplies the "this is the second class" signal.
function draggerTextColor(elm) {
    var isSister = false;
    try { isSister = elm.classList.contains('sisterDragger'); } catch (e) {}
    if (isSister && isDarkMode()) {
        return "#808080";
    }
    return "#111";
}

function applyDraggerText(elm) {
    try { elm.style.color = draggerTextColor(elm); } catch (e) {}
}

function colorDraggers() {
    console.log("Color draggers");
    let chosenName, weekly, drags, sDrags, dragID, sDragID, labDrags, labSister, classList, nameIndex, personData;
    const colorArray = ["mistyrose", "salmon", "lightblue", "cornsilk", "pink", "greenapple", "lightgreen", "wheat", "yellow", "lightlavender", "peachpuff"];

    currentStore.getItem('faculty', function(err, CFC) {
        //get the data for the current faculty memeber, and the array of drag elements

        chosenName = document.getElementById("facultySelect").value;
        nameIndex = CFC.findIndex(obj => obj.lastName + ", " + obj.firstName === chosenName);
        personData = CFC[nameIndex];
        //console.log(personData);
        drags = document.getElementsByClassName("dragger");
        sDrags = document.getElementsByClassName("sisterDragger");

        classList = personData.currentCourses;

        for (let i = 0; i < drags.length; i++) {
            let draggerColor;
            ///get the data for the current dragger
            dragID = drags[i].id;
            //Always derive the sister id from THIS dragger. The old code only set it when the
            //i-th entry of a separate collection existed and never cleared it, so a dragger
            //with no sister kept the previous dragger's sister id and recolored the wrong one.
            sDragID = dragID + "-sister";

            draggerColor = getCourseColor(i);

            //get the information for whether the class is once or twice per week
            let listIndex = drags[i].id.split(".")[1];
            //console.log(listIndex);
            let days = classList[listIndex].days;
            if (days === "" || days === undefined || days.includes("/")) {
                weekly = 2;
            } else {
                weekly = 1;
            }

            if (classList[listIndex].method === "HYB") {
                weekly = 1;
            }

            if (classList[listIndex].method !== "ONLSY" && classList[listIndex].method !== "HYB") {
                //color the draggers & set the formatting
                console.log("weekly", weekly);
                if (weekly && (weekly === 1 || weekly === "1")) {
                    //console.log("Once a week");
                    document.getElementById(dragID).style.backgroundColor = draggerColor;
                    document.getElementById(dragID).style.border = "1px dashed black";
                    document.getElementById(dragID).style.borderRadius = "25px";
                    applyDraggerText(document.getElementById(dragID));
                    let currSDrag = document.getElementById(sDragID);
                    if (currSDrag) {
                        document.getElementById(sDragID).style.backgroundColor = draggerColor;
                        document.getElementById(sDragID).style.opacity = sisterOpacity();
                        document.getElementById(sDragID).style.border = "1px dashed black";
                        document.getElementById(sDragID).style.borderRadius = "25px";
                        applyDraggerText(document.getElementById(sDragID));
                    }

                }
                if (weekly && (weekly === 2 || weekly === "2")) {
                    // console.log("Twice a week");
                    document.getElementById(dragID).style.backgroundColor = draggerColor;
                    document.getElementById(dragID).style.border = "1px solid black";
                    document.getElementById(dragID).style.borderRadius = "25px";
                    applyDraggerText(document.getElementById(dragID));

                    if (document.getElementById(sDragID)) {
                        document.getElementById(sDragID).style.backgroundColor = draggerColor;
                        document.getElementById(sDragID).style.opacity = sisterOpacity();
                        document.getElementById(sDragID).style.border = "1px solid black";
                        document.getElementById(sDragID).style.borderRadius = "25px";
                        applyDraggerText(document.getElementById(sDragID));
                    }
                }
            }
        }

    });
};


function colorWeekDraggers(personData) {
    //console.log("Color draggers");
    //console.log(personData);
    let dragColor;
    let classList = personData.currentCourses;
    let weekly = '';
    // Each faculty member owns ONE color on the weekly grid (keyed by name, not
    // course index) so the many names on the grid stay easy to tell apart.
    dragColor = getWeekGridNameColor(personData.lastName + ", " + personData.firstName);

    if (classList) {
        for (let i = 0; i < classList.length; i++) {
            let courseNum = classList[i].num;
            let courseMethod = classList[i].method;

            if (courseMethod === "STN") {
                // console.log(personData.lastName + ", " + personData.firstName[0]);

                var dragName = personData.lastName + personData.firstName[0] + "#" + i + "/" + courseNum;
                weekly = classList[i].perWeek;

                let draggerID = dragName;
                // console.log("draggerID", draggerID);
                if (draggerID) {
                    document.getElementById(draggerID).style.backgroundColor = dragColor;
                    applyDraggerText(document.getElementById(draggerID));
                }

                let sDraggerID = dragName + "-sister";
                //console.log("sDraggerID", document.getElementById(sDraggerID));
                if (document.getElementById(sDraggerID)) {
                    document.getElementById(sDraggerID).style.backgroundColor = dragColor;
                    document.getElementById(sDraggerID).style.opacity = sisterOpacity();
                    applyDraggerText(document.getElementById(sDraggerID));
                }

                // console.log("i", i, "weekly", weekly, "num", courseNum, "draggerID", draggerID);


                if (weekly === 1 || weekly === "1") {
                    // console.log("Once a week");
                    document.getElementById(draggerID).style.border = "1px dashed black";
                    document.getElementById(draggerID).style.borderRadius = "25px";
                    let sDragger = document.getElementById(sDraggerID);
                    if (sDragger) {
                        sDragger.style.border = "1px dashed black";
                        sDragger.style.borderRadius = "25px";
                    }

                } else {
                    //   console.log("Twice a week");
                    document.getElementById(draggerID).style.border = "1px solid black";
                    document.getElementById(draggerID).style.borderRadius = "25px";
                    if (document.getElementById(sDraggerID)) {
                        document.getElementById(sDraggerID).style.border = "1px solid black";
                        document.getElementById(sDraggerID).style.borderRadius = "25px";
                    }
                }
            }
        };
    }
};

// Deterministic, muted color per course index — stable across reloads and
// shared between a dragger and its sister. Muted hues read calmly on both
// themes while staying distinct from adjacent courses.
const COURSE_COLORS = [
    "hsl(42, 65%, 80%)",    // amber
    "hsl(210, 55%, 80%)",   // blue
    "hsl(140, 45%, 78%)",   // green
    "hsl(280, 40%, 82%)",   // lavender
    "hsl(10, 60%, 82%)",    // peach
    "hsl(180, 50%, 80%)",   // teal
    "hsl(330, 55%, 82%)",   // pink
    "hsl(70, 50%, 80%)"     // yellow-green
];

function getCourseColor(index) {
    return COURSE_COLORS[index % COURSE_COLORS.length];
}

/* ----------------------------------------------------------------------
   Weekly grid: one muted color per faculty NAME (not per course), so the
   many different names on the whole-department grid are easy to tell apart.
   Colors are ranked across the sorted faculty list and spaced by the golden
   angle (137.508°) — that pairing maximizes hue separation for any number
   of names and stays deterministic across reloads.
   ---------------------------------------------------------------------- */
let weekGridNameColors = null;

function computeWeekGridNameColors(facultyArray) {
    weekGridNameColors = {};
    if (facultyArray && facultyArray.length) {
        const names = facultyArray
            .map(p => p.lastName + ", " + p.firstName)
            .sort((a, b) => a.localeCompare(b));
        names.forEach(function(name, i) {
            const hue = Math.round((i * 137.508) % 360);
            weekGridNameColors[name] = "hsl(" + hue + ", 45%, 78%)";
        });
    }
    return weekGridNameColors;
}

function getWeekGridNameColor(fullName) {
    if (weekGridNameColors && weekGridNameColors[fullName]) {
        return weekGridNameColors[fullName];
    }
    return "hsl(42, 65%, 80%)";
}