function surveyParse(preferenceSurvey) {
    console.log("survey parse");
    console.table(preferenceSurvey);
    if (preferenceSurvey.length === 0) {

        return [];
    }
    let fpData = findAndLogDuplicateEmails(preferenceSurvey);
    // console.log(fpData);
    let personPrefs = {};
    let facPrefs = [];
    let headings = fpData[0];
    //console.log(headings);

    let timestamp, email, first, last, reasons, b2b, singleDouble, PTSummer, FTSummer, ptft, ptly, ptty, ftty, ynot4, overLoad, notes, pastTaut, notAvail, wouldLikeToTeach, shouldNotTeach, columnTime, prefTimes, dream;
    FTSummer = "N/A";

    for (let a = 0; a < headings.length; a++) {
        //console.log(headings[a]);
        if (headings[a].includes("Timestamp")) {
            timestamp = a;
        }
        if (headings[a].includes('Username') || headings[a].includes('Email')) {
            email = a;
        }
        if (headings[a].includes("First Name")) {
            first = a;
        }
        if (headings[a].includes("Last Name")) {
            last = a;
        }
        if (headings[a].includes("UNAVAILABLE")) {
            reasons = a;
        }
        if (headings[a].includes("back-to-back")) {
            console.log("Back-to-back found at index: ", a);
            //STUPID SHIM SINCE STUPID GOOGLE FORMS PUT IT IN TWICE
            b2b = a;
           }

        if (headings[a].includes("75")) {
            singleDouble = a;
        }

        if (headings[a].includes("Part-Time") && headings[a].includes("3 courses")) {
            ptft = "PT";
            ptty = a;
        }

        if (headings[a].includes("Part-Time") && headings[a].includes("summer")) {
            PTSummer = a;
        }

       // if (headings[a].includes("Part-Time") && headings[a].includes("should we")) {
       //     ptty = parseInt(a);
       // }
        
       if (headings[a].includes("Full-Time") && headings[a].includes("should")) {
            ptft = "FT"
            ftty = a; //parseInt(a);
        }
        if (headings[a].includes("less than 4")) {
            ynot4 = a;
        }
        if (headings[a].includes("overload")) {
            overLoad = a;
        }

        if (headings[a].includes("Full-Time") && headings[a].includes("summer")) {
            FTSummer = a;
        }


        if (headings[a].includes("Anything else")) {
            notes = a;
        }
    };


    //GET TEACHER RESPONSES
    //console.log(fpData);
   


    for (let i = 1; i < fpData.length; i++) {

        dream = "";
        notAvail = "";
        pastTaut = "";
        wouldLikeToTeach = "";
        shouldNotTeach = "";
        classesYesorNo = "";

        for (let b = 0; b < headings.length; b++) {
            if (headings[b].includes('Schedule Requests')) {
                let headingIndex = b;
                // console.log("Heading Index: ", headingIndex);
                columnTime = fpData[0][headingIndex].split("[")[1].split("]")[0];
               // console.log("Column Time: ", columnTime);
                if (fpData[i][headingIndex].includes("PREFER")) {
                    dream += columnTime + ";";
                }
                if (fpData[i][headingIndex].includes("CANNOT")) {
                    notAvail += columnTime + ";";
                }
            }

            if (headings[b].includes("experience") || headings[b].includes("goals")) {
                headingIndex = b;
                classesYesorNo = fpData[0][headingIndex].split("[")[1].split("]")[0];
                let justClassNumber = classesYesorNo.split(" --")[0];

                if (fpData[i][b].includes("past")) {
                    pastTaut += justClassNumber + ";";
                }
                if (fpData[i][b].includes("never") || fpData[i][b].includes("willing")) {
                    wouldLikeToTeach += justClassNumber + ";";
                }
                if (fpData[i][b].includes("not teach")) {
                    shouldNotTeach += justClassNumber + ";";

                }
            }
        };


        personPrefs[i] = {

            "prefEmail": fpData[i][email],
            "name": capitalizeFirstLetter(fpData[i][last]).trim() + ", " + capitalizeFirstLetter(fpData[i][first].trim()),
            "factors": fpData[i][reasons],
            "numBackToBack": fpData[i][b2b],
            "singleDouble": fpData[i][singleDouble],
           // "PTLastYear": Number(fpData[i][ptly]),
            "PTSummer": fpData[i][PTSummer],
            "PTThisYear": fpData[i][ptty],
            "FTThisYear": fpData[i][ftty],
            "FTSummer": fpData[i][FTSummer],
            "whyNot4": fpData[i][ynot4],
            "overLoad": fpData[i][overLoad],
            "comments": fpData[i][notes],
            "dream": dream,
            "notAvail": notAvail,
            "past": pastTaut,
            "wouldLike": wouldLikeToTeach,
            "shouldNot": shouldNotTeach
        }

        console.log(personPrefs[i].name, personPrefs[i].numBackToBack, fpData[i][b2b]);
        facPrefs.push(personPrefs[i]);

    };
    console.table(facPrefs);

    matchPrefsNametoFacultyName(facPrefs);
    sortAndDisplayPrefs(facPrefs);

};



function capitalizeFirstLetter(string) {
    let firstPart = string.charAt(0).toUpperCase();
    let secondPart = string.slice(1);
    return firstPart + secondPart;
};

function findAndLogDuplicateEmails(facPrefs) {
    //Resolve the Timestamp and Email columns from the header row (index 0) using the SAME
    //includes() logic the parser uses below — not the fixed columns 0 and 1. If a survey
    //export's first two columns are not Timestamp/Email, the dedup keys on the right cells.
    const headings = (facPrefs && facPrefs[0]) || [];
    const findCol = function(test) {
        for (let h = 0; h < headings.length; h++) {
            if (test(String(headings[h]))) { return h; }
        }
        return -1;
    };
    const timestampCol = findCol(function(h) { return h.includes("Timestamp"); });
    const emailCol = findCol(function(h) { return h.includes("Username") || h.includes("Email"); });

    const cleanedData = removeDuplicateEmailsAndKeepLatest(facPrefs, timestampCol, emailCol);
    console.log("cleanedData: ");
    console.table(cleanedData);
    return cleanedData;

};

function removeDuplicateEmailsAndKeepLatest(array, timestampCol, emailCol) {
    //With unknown columns (not found in the header: -1) we can't dedup reliably, so leave
    //the data untouched rather than risk deleting valid rows by a wrong index. Note columns
    //legitimately start at 0 (e.g. a Google-Forms export whose first column IS Timestamp),
    //so the guard is "not found", not "first position".
    if (timestampCol < 0 || emailCol < 0) {
        return array;
    }

    //Find the latest-timestamp row for each email. Emails are trimmed and lower-cased so
    //"Bob@x.edu" and "bob@X.edu" are the same respondent (matching how matchPrefsNametoFaculty
    //Name compares emails later).
    const latestIndex = new Map();
    const latestTime = new Map();
    for (let i = array.length - 1; i >= 1; i--) {
        const email = String(array[i][emailCol] || "").trim().toLowerCase();
        if (!email) { continue; }
        const t = new Date(array[i][timestampCol]).getTime();
        const prev = latestTime.has(email) ? latestTime.get(email) : -Infinity;
        if (!latestTime.has(email) || t > prev) {
            latestTime.set(email, t);
            latestIndex.set(email, i);
        }
    }

    //The old code spliced rows out of `array` while keeping indexes in emailMap — a splice
    //shifts every later index down by one, so a "delete the previous entry" could remove the
    //wrong (shifted) row. Rebuilding the kept rows avoids that entirely.
    const keep = [array[0]]; //header row
    for (let i = 1; i < array.length; i++) {
        const email = String(array[i][emailCol] || "").trim().toLowerCase();
        //Keep the row when it has no email (nothing to dedup on) OR it is the latest for its email.
        if (!email || (latestIndex.has(email) && latestIndex.get(email) === i)) {
            keep.push(array[i]);
        }
    }
    return keep;
};


function matchPrefsNametoFacultyName(prefs) {
    console.log(prefs);
    if (!prefs) {
        return;
    }
    try {
        currentStore.getItem('faculty', function(err, fac) {
            if (err) throw err;
            //console.table(fac);
            let missingNames = [];
            if (fac) {
                for (let i = 0; i < fac.length; i++) {
                    if (isAvailability(fac[i].available)) {
                        let prefIndex = prefs.map(function(e) { return e.prefEmail; }).indexOf(fac[i].email);
                        //if (prefIndex < 0) {
                        //check to see if the last name and first initial match.
                        //Compare case-insensitively: the survey name is only first-letter-capitalised
                        //("SMITH, john" -> "Smith, john") while the roster last/first use the raw
                        //entered case ("SMITH"/"John"), so a strict === match wrongly lists a
                        //respondent who DID submit as "missing". Guard an empty first name too
                        //(firstName[0] would be undefined and the key "lastNameundefined").
                        let facLastName = (fac[i].lastName || "").toLowerCase();
                        let facFirstInitial = (fac[i].firstName && fac[i].firstName[0]) ? fac[i].firstName[0].toLowerCase() : "";
                        let nameIndex = prefs.map(function(e) {
                            let parts = (e.name || "").split(", ");
                            if (parts.length > 1 && parts[0] && parts[1]) {
                                return parts[0].toLowerCase() + parts[1][0].toLowerCase();
                            }
                            return (e.name || "").toLowerCase();
                        }).indexOf(facLastName + facFirstInitial);
                        if (nameIndex < 0 && prefIndex < 0) {

                            //console.log("Missing: ", fac[i].email, fac[i].lastName);
                            missingNames.push(fac[i].lastName + " " + fac[i].firstName[0] + ".");
                        }
                    }
                }

            }
            console.log(missingNames);
            document.getElementById("missing").innerHTML = "";
            if (missingNames.length > 0) {
                document.getElementById("missingDiv").style.display = "block";
                for (let j = 0; j < missingNames.length - 1; j++) {
                    //GET ALL THE MISSING NAMES BUT THE LAST
                    document.getElementById("missing").innerHTML += missingNames[j] + ", ";
                }
                //THIS JUST ENSURE THAT THE FINAL COMMA IS DROPPED FROM THE LAST NAME
                document.getElementById("missing").innerHTML += missingNames[missingNames.length - 1];
                document.getElementById("numberMissing").innerHTML = missingNames.length;
            } else {
                console.log("Could not find saved faculty names. You may need to enter them manually, or use the 'Load Spreadsheet' button.");
            }
        });


    } catch (error) {
        console.log(error);
    }
};