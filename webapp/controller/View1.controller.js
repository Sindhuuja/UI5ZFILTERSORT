sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox"
], function (Controller, JSONModel, MessageToast, MessageBox) {
    "use strict";

    return Controller.extend("com.fiori.ztask.controller.View1", {

        onInit: function () {
            var oJSONModel = new JSONModel({
                headers : [],
                allRows : []
            });
            this.getView().setModel(oJSONModel, "headerModel");

            var oRouter = this.getOwnerComponent().getRouter();
            oRouter.getRoute("RouteView1").attachPatternMatched(this.onRouteMatched.bind(this), this);
        },

        onRouteMatched: function () {
            this.loadHeaderData();
        },

        // ---------------------------------------------------------------
        // Convert OData DateTime to a JS Date object safely
        // OData V2 can return either a JS Date object OR a /Date(ms)/ string
        // ---------------------------------------------------------------
        toJSDate: function (oValue) {
            if (!oValue) { return null; }
            if (oValue instanceof Date) { return oValue; }
            if (typeof oValue === "string" && oValue.indexOf("/Date(") !== -1) {
                var ms = parseInt(oValue.replace("/Date(", "").replace(")/", ""), 10);
                return new Date(ms);
            }
            return null;
        },

        // ---------------------------------------------------------------
        // Format a JS Date to display string "DD.MM.YYYY"
        // Using a fixed format so display and DatePicker always match
        // ---------------------------------------------------------------
        formatDate: function (oDate) {
            if (!oDate || isNaN(oDate.getTime())) { return ""; }
            var dd   = String(oDate.getDate()).padStart(2, "0");
            var mm   = String(oDate.getMonth() + 1).padStart(2, "0");
            var yyyy = oDate.getFullYear();
            return dd + "." + mm + "." + yyyy;   // e.g. 05.01.2024
        },

        // ---------------------------------------------------------------
        // Load Header Data — $expand brings Item data in same OData call
        // ---------------------------------------------------------------
        loadHeaderData: function () {
            var oView       = this.getView();
            var oODataModel = oView.getModel();

            oView.setBusy(true);

            oODataModel.read("/ORDERDETAILSSet", {
                urlParameters: {
                    "$expand": "HEADERTOITEM"
                },
                success: function (oData) {
                    oView.setBusy(false);

                    var aRows = [];

                    oData.results.forEach(function (oRecord) {

                        // Convert to JS Date — keep the raw Date for OData update
                        var oJSDate = this.toJSDate(oRecord.Odate);

                        aRows.push({
                            Ono      : oRecord.Ono,
                            OdateRaw : oJSDate,                    // JS Date — used in OData update payload
                            Odate    : this.formatDate(oJSDate),   // "DD.MM.YYYY" string — used for display
                            Pmtmd    : oRecord.Pmtmd,
                            editMode : false
                        });
                    }.bind(this));

                    var oJSONModel = oView.getModel("headerModel");
                    oJSONModel.setProperty("/headers", aRows);
                    // Deep copy for master — used by Clear filter
                    oJSONModel.setProperty("/allRows", JSON.parse(JSON.stringify(aRows)));

                    // Fill all 3 filter dropdowns from the loaded data
                    this.populateFilterDropdowns(aRows);

                }.bind(this),

                error: function (oError) {
                    oView.setBusy(false);
                    var sMessage = "Error loading data.";
                    try {
                        var oResponse = JSON.parse(oError.responseText);
                        sMessage = oResponse.error.message.value;
                    } catch (e) {
                        sMessage = oError.message || sMessage;
                    }
                    MessageBox.error(sMessage);
                }
            });
        },

        // ---------------------------------------------------------------
        // Fill all 3 filter ComboBoxes from the already-loaded table data
        // No extra OData call needed
        // ---------------------------------------------------------------
        populateFilterDropdowns: function (aRows) {
            var oCbOno   = this.byId("cbOno");
            var oCbPmtmd = this.byId("cbPmtmd");
            var oMcbYear = this.byId("mcbYear");

            oCbOno.removeAllItems();
            oCbPmtmd.removeAllItems();
            oMcbYear.removeAllItems();

            var aOnoSeen   = [];
            var aPmtmdSeen = [];
            var aYearSeen  = [];

            aRows.forEach(function (oRow) {

                // Unique Order Numbers
                if (oRow.Ono && aOnoSeen.indexOf(oRow.Ono) === -1) {
                    aOnoSeen.push(oRow.Ono);
                    oCbOno.addItem(new sap.ui.core.Item({ key: oRow.Ono, text: oRow.Ono }));
                }

                // Unique Payment Modes
                if (oRow.Pmtmd && aPmtmdSeen.indexOf(oRow.Pmtmd) === -1) {
                    aPmtmdSeen.push(oRow.Pmtmd);
                    oCbPmtmd.addItem(new sap.ui.core.Item({ key: oRow.Pmtmd, text: oRow.Pmtmd }));
                }

                // Unique Years — extract from "DD.MM.YYYY" → last 4 chars
                if (oRow.Odate) {
                    var sYear = oRow.Odate.slice(-4);
                    if (sYear && aYearSeen.indexOf(sYear) === -1) {
                        aYearSeen.push(sYear);
                        oMcbYear.addItem(new sap.ui.core.Item({ key: sYear, text: sYear }));
                    }
                }
            });
        },

        // ---------------------------------------------------------------
        // onGoFilter — fired by FilterBar "search" event (Go button)
        // Filters the table in memory using the master copy (allRows)
        // ---------------------------------------------------------------
        onGoFilter: function () {

            // Read values from the 3 filter controls inside the FilterBar
            var sPmtmd = this.byId("cbPmtmd").getSelectedKey();
            var sOno   = this.byId("cbOno").getSelectedKey();
            var aYears = this.byId("mcbYear").getSelectedKeys();

            // Always filter from allRows (master copy), not current headers
            // This ensures repeated Go clicks work correctly
            var aAllRows = this.getView().getModel("headerModel").getProperty("/allRows");

            var aFiltered = aAllRows.filter(function (oRow) {

                // Payment Mode filter — skip if nothing selected
                var bPmtmd = !sPmtmd || (oRow.Pmtmd === sPmtmd);

                // Order Number filter — skip if nothing selected
                var bOno = !sOno || (oRow.Ono === sOno);

                // Year filter — last 4 chars of "dd.MM.yyyy" is the year
                var bYear = true;
                if (aYears.length > 0) {
                    var sRowYear = oRow.Odate ? oRow.Odate.slice(-4) : "";
                    bYear = (aYears.indexOf(sRowYear) !== -1);
                }

                return bPmtmd && bOno && bYear;
            });

            this.getView().getModel("headerModel").setProperty("/headers", aFiltered);
        },

        // ---------------------------------------------------------------
        // onClearFilter — fired by FilterBar "clear" event (Clear button)
        // Resets all controls and restores full table data
        // ---------------------------------------------------------------
        onClearFilter: function () {

            // Reset all 3 filter controls
            this.byId("cbPmtmd").setSelectedKey("");
            this.byId("cbOno").setSelectedKey("");
            this.byId("mcbYear").setSelectedKeys([]);

            // Restore full data from master copy — no extra OData call needed
            var aAllRows = this.getView().getModel("headerModel").getProperty("/allRows");
            this.getView().getModel("headerModel").setProperty("/headers", JSON.parse(JSON.stringify(aAllRows)));

            MessageToast.show("Filters cleared.");
        },

        // ---------------------------------------------------------------
        // Edit Row — flip editMode to true for that row
        // ---------------------------------------------------------------
        onEditRow: function (oEvent) {
            var oItem = oEvent.getSource().getParent().getParent(); // Button > HBox > ColumnListItem
            var sPath = oItem.getBindingContext("headerModel").getPath();
            this.getView().getModel("headerModel").setProperty(sPath + "/editMode", true);
        },

        // ---------------------------------------------------------------
        // Save Row — send OData UPDATE with correct Date object
        // ---------------------------------------------------------------
        onSaveRow: function (oEvent) {
            var oItem = oEvent.getSource().getParent().getParent();
            var sPath = oItem.getBindingContext("headerModel").getPath();

            var oRow        = this.getView().getModel("headerModel").getProperty(sPath);
            var oView       = this.getView();
            var oODataModel = oView.getModel();

            // Parse the edited date string "DD.MM.YYYY" back to a JS Date
            // so the OData model sends the correct Edm.DateTime value
            var oUpdatedDate = oRow.Odate;   // already a Date object

            // OData key path
            var sODataPath = "/ORDERDETAILSSet('" + oRow.Ono + "')";

            // Payload — Odate must be a JS Date object, NOT a string
      var oPayload = {
    Ono: oRow.Ono,
    Odate: oRow.Odate,   // already correct Date object
    Pmtmd: oRow.Pmtmd
};

            oView.setBusy(true);

            oODataModel.update(sODataPath, oPayload, {

                success: function () {
                    oView.setBusy(false);
                    MessageToast.show("Order " + oRow.Ono + " saved successfully.");

                    // Update OdateRaw with the new parsed date
                    oView.getModel("headerModel").setProperty(sPath + "/OdateRaw", oUpdatedDate);

                    // Switch back to display mode
                    oView.getModel("headerModel").setProperty(sPath + "/editMode", false);

                    // Sync master copy
                    var aAllRows = oView.getModel("headerModel").getProperty("/allRows");
                    aAllRows.forEach(function (oMasterRow) {
                        if (oMasterRow.Ono === oRow.Ono) {
                            oMasterRow.Pmtmd    = oRow.Pmtmd;
                            oMasterRow.Odate    = oRow.Odate;
                            oMasterRow.OdateRaw = oUpdatedDate;
                        }
                    });
                    oView.getModel("headerModel").setProperty("/allRows", aAllRows);
                },

                error: function (oError) {
                    oView.setBusy(false);
                    // Show exact backend warning/error message
                    var sMessage = "Error saving record.";
                    try {
                        var oResponse = JSON.parse(oError.responseText);
                        sMessage = oResponse.error.message.value;
                    } catch (e) {
                        sMessage = oError.message || sMessage;
                    }
                    MessageBox.error(sMessage);
                }
            });
        },

        // ---------------------------------------------------------------
        // Parse "DD.MM.YYYY" string back to a JS Date object
        // Used before sending to OData backend
        // ---------------------------------------------------------------
   parseDateString: function (oDate) {

    // If already Date → return directly
    if (!oDate) {
        return null;
    }

    if (oDate instanceof Date) {
        return oDate;
    }

    // If string comes (fallback case)
    if (typeof oDate === "string") {

        // Try ISO format first
        var d = new Date(oDate);
        if (!isNaN(d.getTime())) {
            return d;
        }

        // Try DD.MM.YYYY format
        var aParts = oDate.split(".");
        if (aParts.length === 3) {
            var d2 = new Date(
                parseInt(aParts[2], 10),
                parseInt(aParts[1], 10) - 1,
                parseInt(aParts[0], 10)
            );
            return isNaN(d2.getTime()) ? null : d2;
        }
    }

    return null;
},

        onRefreshHeader: function () {
            this.loadHeaderData();
            MessageToast.show("Data refreshed.");
        },

        onNavToView2: function () {
            this.getOwnerComponent().getRouter().navTo("RouteView2");
        }

    });
  });
    
