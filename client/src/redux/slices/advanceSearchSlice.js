import { createSlice } from "@reduxjs/toolkit";
import moment from "moment";
import { filterTasks } from "services/taskSearch";
import { listFilterKey } from 'utils/listFilters';

const initialState = {
  searchValue: {},
  getTagValues: [],
  searchResult: [],
  views: {},
  activeViewKey: '',
};

const advanceSearchSlice = createSlice({
  name: "advanceSearchValue",
  initialState,
  reducers: {
    updateListView(state, action) {
      const { key, patch } = action.payload;
      state.views ||= {};
      state.views[key] = { ...state.views[key], ...patch };
      if (patch.criteria) state.activeViewKey = key;
    },
    setSearchValue(state, action) {
      state.searchValue = action.payload;
    },
    setGetTagValues(state, action) {
      state.getTagValues = action.payload;
      if (state.activeViewKey) {
        state.views ||= {};
        state.views[state.activeViewKey] = { ...state.views[state.activeViewKey], tags: action.payload };
      }
    },
    getSearchData(state, action) {
      if (action.payload.values) {
        const key = listFilterKey(action.payload.type);
        state.views ||= {};
        state.views[key] = { ...state.views[key], criteria: action.payload.values, legacyType: action.payload.type, query: '' };
        state.activeViewKey = key;
      }
      switch (action.payload.type) {
        case "Tasks":
          state.searchResult = filterTasks(action.payload.allData || [], "", action.payload.values || {});
          break;
        case "TasksSearch":
          state.searchResult = action.payload.searchData;
          break;
        case "Meeting":
          state.searchResult = action.payload.allData?.filter((item) => {
            const itemDate = new Date(item.dateTime);
            const momentDate = moment(itemDate).format("YYYY-MM-DD");
            const timeItemDate = new Date(item.timestamp);
            const timeMomentDate = moment(timeItemDate).format("YYYY-MM-DD");
            return (
              (!action?.payload?.values?.agenda ||
                (item?.agenda &&
                  item?.agenda
                    .toLowerCase()
                    .includes(
                      action?.payload?.values?.agenda?.toLowerCase(),
                    ))) &&
              (!action?.payload?.values?.createBy ||
                (item?.createBy &&
                  item?.createBy
                    .toLowerCase()
                    .includes(
                      action?.payload?.values?.createBy?.toLowerCase(),
                    ))) &&
              (!action?.payload?.values?.startDate ||
                momentDate >= action?.payload?.values?.startDate) &&
              (!action?.payload?.values?.endDate ||
                momentDate <= action?.payload?.values?.endDate) &&
              (!action?.payload?.values?.timeStartDate ||
                timeMomentDate >= action?.payload?.values?.timeStartDate) &&
              (!action?.payload?.values?.timeEndDate ||
                timeMomentDate <= action?.payload?.values?.timeEndDate)
            );
          });
          break;
        case "MeetingSearch":
          state.searchResult = action.payload.searchData;
          break;
        case "Calls":
          state.searchResult = action.payload.allData?.filter(
            (item) =>
              (!action.payload.values?.senderName ||
                (item?.senderName &&
                  item?.senderName
                    .toLowerCase()
                    .includes(
                      action.payload.values?.senderName?.toLowerCase(),
                    ))) &&
              (!action.payload.values?.realetedTo ||
                (action.payload.values.realetedTo === "contact"
                  ? item.createByContact
                  : item.createByLead)) &&
              (!action.payload.values?.createByName ||
                (item?.createByName &&
                  item?.createByName
                    .toLowerCase()
                    .includes(
                      action.payload.values?.createByName?.toLowerCase(),
                    ))),
          );
          break;
        case "CallsSearch":
          state.searchResult = action.payload.searchData;
          break;
        case "Leads":
          state.searchResult = action.payload.allData?.filter(
            (item) =>
              !action.payload.values?.leadStatus ||
              (item?.leadStatus &&
                item?.leadStatus
                  .toLowerCase()
                  .includes(action.payload.values?.leadStatus?.toLowerCase())),
          );
          break;
        case "Email":
          state.searchResult = action.payload.allData?.filter(
            (item) =>
              (!action.payload.values?.senderName ||
                (item?.senderName &&
                  item?.senderName
                    .toLowerCase()
                    .includes(
                      action.payload.values?.senderName?.toLowerCase(),
                    ))) &&
              (!action.payload.values?.realetedTo ||
                (action.payload.values.realetedTo === "contact"
                  ? item.createByContact
                  : item.createByLead)) &&
              (!action.payload.values?.createByName ||
                (item?.createByName &&
                  item?.createByName
                    .toLowerCase()
                    .includes(
                      action.payload.values?.createByName?.toLowerCase(),
                    ))),
          );
          break;
        case "EmailSearch":
          state.searchResult = action.payload.searchData;
          break;
        case "Users":
          state.searchResult = action?.payload?.allData?.filter(
            (item) =>
              (!action.payload?.values?.firstName ||
                (item?.firstName &&
                  item?.firstName
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.firstName?.toLowerCase(),
                    ))) &&
              (!action.payload?.values?.username ||
                (item?.username &&
                  item?.username
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.username?.toLowerCase(),
                    ))) &&
              (!action.payload?.values?.lastName ||
                (item?.lastName &&
                  item?.lastName
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.lastName?.toLowerCase(),
                    ))),
          );
          break;
        case "UsersSearch":
          state.searchResult = action.payload.searchData;
          break;
        case "Opprtunity":
          state.searchResult = action?.payload?.allData?.filter(
            (item) =>
              (!action.payload?.values?.opportunityName ||
                (item?.opportunityName &&
                  item?.opportunityName
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.opportunityName?.toLowerCase(),
                    ))) &&
              (!action.payload?.values?.accountName2 ||
                (item?.accountName2 &&
                  item?.accountName2
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.accountName2?.toLowerCase(),
                    ))) &&
              (!action.payload?.values?.opportunityAmount ||
                (item?.opportunityAmount &&
                  item?.opportunityAmount
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.opportunityAmount?.toLowerCase(),
                    ))) &&
              (!action.payload?.values?.expectedCloseDate ||
                (item?.expectedCloseDate &&
                  item?.expectedCloseDate
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.expectedCloseDate?.toLowerCase(),
                    ))) &&
              (!action.payload?.values?.salesStage ||
                (item?.salesStage &&
                  item?.salesStage
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.salesStage?.toLowerCase(),
                    ))),
          );
          break;
        case "OpprtunitySearch":
          state.searchResult = action.payload.searchData;
          break;
        case "Account":
          state.searchResult = action?.payload?.allData?.filter(
            (item) =>
              (!action.payload?.values?.name ||
                (item?.name &&
                  item?.name
                    .toLowerCase()
                    .includes(action.payload?.values?.name?.toLowerCase()))) &&
              (!action.payload?.values?.officePhone ||
                (item?.officePhone &&
                  item?.officePhone
                    .toString()
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.officePhone
                        ?.toString()
                        .toLowerCase(),
                    ))) &&
              (!action.payload?.values?.fax ||
                (item?.fax &&
                  item?.fax
                    .toString()
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.fax?.toString().toLowerCase(),
                    ))) &&
              (!action.payload?.values?.emailAddress ||
                (item?.emailAddress &&
                  item?.emailAddress
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.emailAddress?.toLowerCase(),
                    ))),
          );
          break;
        case "AccountSearch":
          state.searchResult = action.payload.searchData;
          break;
        case "quotes":
          state.searchResult = action?.payload?.allData?.filter(
            (item) =>
              (!action.payload?.values?.quoteNumber ||
                (item?.quoteNumber &&
                  item?.quoteNumber
                    ?.toString()
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.quoteNumber
                        ?.toString()
                        .toLowerCase(),
                    ))) &&
              (!action.payload?.values?.title ||
                (item?.title &&
                  item?.title
                    .toString()
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.title?.toString().toLowerCase(),
                    ))) &&
              (!action.payload?.values?.quoteStage ||
                (item?.quoteStage &&
                  item?.quoteStage
                    .toString()
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.quoteStage
                        ?.toString()
                        .toLowerCase(),
                    ))) &&
              (!action.payload?.values?.contactName ||
                (item?.contactName &&
                  item?.contactName
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.contactName?.toLowerCase(),
                    ))) &&
              (!action.payload?.values?.accountName ||
                (item?.accountName &&
                  item?.accountName
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.accountName?.toLowerCase(),
                    ))) &&
              (!action.payload?.values?.grandTotal ||
                (item?.grandTotal &&
                  item?.grandTotal
                    ?.toString()
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.grandTotal
                        ?.toString()
                        .toLowerCase(),
                    ))) &&
              (!action.payload?.values?.validUntil ||
                (item?.validUntil &&
                  item?.validUntil
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.validUntil?.toLowerCase(),
                    ))),
          );
          break;
        case "QuotesSearch":
          state.searchResult = action.payload.searchData;
          break;
        case "invoice":
          state.searchResult = action?.payload?.allData?.filter(
            (item) =>
              (!action.payload?.values?.invoiceNumber ||
                (item?.invoiceNumber &&
                  item?.invoiceNumber
                    ?.toString()
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.invoiceNumber
                        ?.toString()
                        .toLowerCase(),
                    ))) &&
              (!action.payload?.values?.title ||
                (item?.title &&
                  item?.title
                    .toString()
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.title?.toString().toLowerCase(),
                    ))) &&
              (!action.payload?.values?.status ||
                (item?.status &&
                  item?.status
                    .toString()
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.status?.toString().toLowerCase(),
                    ))) &&
              (!action.payload?.values?.contactName ||
                (item?.contactName &&
                  item?.contactName
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.contactName?.toLowerCase(),
                    ))) &&
              (!action.payload?.values?.accountName ||
                (item?.accountName &&
                  item?.accountName
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.accountName?.toLowerCase(),
                    ))) &&
              (!action.payload?.values?.grandTotal ||
                (item?.grandTotal &&
                  item?.grandTotal
                    ?.toString()
                    .toLowerCase()
                    .includes(
                      action.payload?.values?.grandTotal
                        ?.toString()
                        .toLowerCase(),
                    ))),
          );
          break;
        case "InvoiceSearch":
          state.searchResult = action.payload.searchData;
          break;
        case "template":
          state.searchResult = action.payload.searchData;
          break;
        default:
      }
    },
  },
});

export const { setSearchValue, setGetTagValues, getSearchData, updateListView } =
  advanceSearchSlice.actions;
export default advanceSearchSlice.reducer;
