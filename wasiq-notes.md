- i hidded questionare for now cuz its not fully implemented and we dont know what to do with patient portal, we will get to it back later


### 🛠️ **Changes Made**

#### 1. **Templates Page** (`/templates`)
- ✅ Hidden questionnaires tab from the tab list (changed from 3 tabs to 2)
- ✅ Commented out entire questionnaires tab content
- ✅ Hidden questionnaire-related imports, state variables, and functions
- ✅ Removed SimpleQuestionnaireBuilder modal

#### 2. **Patient Profile** (`/patients/{id}`)
- ✅ Hidden questionnaires tab from patient tabs (changed from 6 tabs to 5)
- ✅ Commented out questionnaires statistics count in the overview
- ✅ Hidden questionnaire response viewing modal
- ✅ Removed questionnaire download/print functionality
- ✅ Hidden all questionnaire-related state and functions

#### 3. **Patient Portal** (public patient interface)
- ✅ Hidden entire questionnaires section that patients use to fill forms
- ✅ Commented out questionnaire-related imports and interfaces
- ✅ Hidden questionnaire submission functionality
- ✅ Removed questionnaire response handling

#### 4. **Notification Settings**
- ✅ Hidden "Questionnaire Submitted by Patient" notification option
- ✅ Updated notification types array to exclude questionnaire events

#### 5. **Navigation & Components**
- ✅ Fixed Header notification click handler (removed questionnaire navigation)
- ✅ Updated NotificationsList component (removed questionnaire routing)
- ✅ Hidden questionnaire-related notification types



-------------

fix and get to work search for all pages ( partially done for communications page)
✅

-----------
Chnaging the desctrctive red to be more subtle (partilly done but need test)
✅

------------
get the patient profile done sections like docs ect with all needed buttons working in a robust way
✅
--------

get page specific searche done

--------------------------


review statistics page
✅

----------

look into updating models (GPT 5 is released)

------------

email page dilaogs backgorund need fix

--------------
file naming might need fix 

--------------------

fix the scroller of journal de consultations page

---------------

test-realtime diable for now

----------

git email done