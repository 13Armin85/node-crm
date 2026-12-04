import AssigneeSelect from "./AssigneeSelect";
import { isAdmin } from 'roles';
import { LocalizedText, tr, withLocalization } from 'i18n/runtime';
import ManagedFormLayout from 'components/dynamicForm/ManagedFormLayout';
import { CloseIcon } from "@chakra-ui/icons";
import {
  Box,
  Button,
  Checkbox,
  Flex,
  FormLabel,
  Grid,
  GridItem,
  IconButton,
  Input,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Select,
  Text,
  Textarea,
} from "@chakra-ui/react";
import ContactModel from "components/commonTableModel/ContactModel";
import LeadModel from "components/commonTableModel/LeadModel";
import Spinner from "components/spinner/Spinner";
import { useFormik } from "formik";
import { useEffect, useState } from "react";
import { LiaMousePointerSolid } from "react-icons/lia";
import { TaskSchema } from "schema";
import { getApi, postApi } from "services/api";
import moment from "moment";
import { putApi } from "services/api";
import dayjs from "dayjs";
import { useSelector } from "react-redux";
import { formLabel } from 'utils/formValue';
import { toast } from "react-toastify";

const selectionValue = (value) => {
  if (!value || typeof value !== "object") return value || "";
  return value._id || value.id || value.value || value.status || value.key || "";
};

const normalizeTaskCategory = (value) =>
  ({ none: "None", contact: "Contact", lead: "Lead" }[
    String(selectionValue(value)).toLowerCase()
  ] || "None");

const normalizeTaskStatus = (value) => {
  const status = String(selectionValue(value) || "todo");
  return ["todo", "inProgress", "pending", "onHold", "completed"].includes(status)
    ? status
    : "todo";
};

const normalizeTaskPriority = (value) => {
  const priority = String(selectionValue(value) || "normal").toLowerCase();
  return ["low", "normal", "high", "urgent"].includes(priority)
    ? priority
    : "normal";
};

const priorityColors = {
  low: { backgroundColor: "#E8F5E9", borderColor: "#66BB6A", textColor: "#1B5E20" },
  normal: { backgroundColor: "#E3F2FD", borderColor: "#42A5F5", textColor: "#0D47A1" },
  high: { backgroundColor: "#FFEBEE", borderColor: "#EF5350", textColor: "#8E1010" },
  urgent: { backgroundColor: "#FFEBEE", borderColor: "#EF5350", textColor: "#8E1010" },
};

const formatTaskDate = (value, allDay) => {
  if (!value) return "";
  return dayjs(value).format(allDay ? "YYYY-MM-DD" : "YYYY-MM-DDTHH:mm");
};

const AddEdit = (props) => {
  const {
    onClose,
    isOpen,
    fetchData,
    userAction,
    setAction,
    id,
    view,
    data,
  } = props;

  const [user] = useState(() => JSON.parse(localStorage.getItem("user")));
  const [initialStart] = useState(() => dayjs().format("YYYY-MM-DDTHH:mm"));
  const userId = user?._id;
  const [assignToLeadData, setAssignToLeadData] = useState([]);
  const [assignToContactData, setAssignToContactData] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [isLoding, setIsLoding] = useState(false);
  const [contactModelOpen, setContactModel] = useState(false);
  const [leadModelOpen, setLeadModel] = useState(false);
  const leadData = useSelector((state) => state?.leadData?.data);

  const today = new Date()?.toISOString()?.split("T")[0];
  const todayTime = new Date()?.toISOString()?.split(".")[0];

  const contactData = useSelector((state) => state?.contactData?.data);

  const initialValues = {
    opportunity: props.opportunityId,
    title: tr("New Task"),
    category:
      props?.leadContect === "contactView"
        ? "Contact"
        : props?.leadContect === "leadView"
          ? "Lead"
          : "None",
    description: "",
    notes: "",
    assignTo: props?.leadContect === "contactView" && id ? id : "",
    assignToLead: props?.leadContect === "leadView" && id ? id : "",
    assignedToUser: userId,
    reminder: "",
    start: initialStart,
    end: "",
    priority: "normal",
    status: "todo",
    ...priorityColors.normal,
    allDay: false,
    display: "",
    url: "",
    createBy: userId,
  };

  const formik = useFormik({
    initialValues: initialValues,
    validationSchema: TaskSchema,
    enableReinitialize: true,
    onSubmit: (values, { resetForm }) => {
      return AddData();
    },
  });

  const {
    errors,
    touched,
    values,
    handleBlur,
    handleChange,
    handleSubmit,
    setFieldValue,
    resetForm,
  } = formik;

  const AddData = async () => {
    const payload = {
      ...values,
      title: String(values.title || "").trim() || tr("New Task"),
      start: formatTaskDate(values.start, values.allDay) || initialStart,
      end: formatTaskDate(values.end, values.allDay),
    };
    if (!isAdmin(user)) {
      delete payload.assignedToUser;
      delete payload.delegatedBy;
    }
    if (userAction === "add") {
      try {
        setIsLoding(true);

        let response = await postApi("api/task/add", payload);
        if (response?.status === 200) {
          formik.resetForm();
          onClose();
          fetchData?.(1);
          setAction?.((pre) => !pre);
        } else {
          toast.error(tr(response?.status === 403 ? "You can only create tasks for yourself" : "Failed to create task"));
        }
      } catch (e) {
        toast.error(tr("Failed to create task"));
      } finally {
        setIsLoding(false);
      }
    } else if (userAction === "edit") {
      try {
        setIsLoding(true);

        if (values?.start) {
          values.start = values?.allDay
            ? moment(values?.start)?.format("YYYY-MM-DD")
            : moment(values?.start)?.format("YYYY-MM-DD HH:mm");
        }
        if (values?.end) {
          values.end = values?.allDay
            ? moment(values?.end)?.format("YYYY-MM-DD")
            : moment(values?.end)?.format("YYYY-MM-DD HH:mm");
        }

        let response = await putApi(`api/task/edit/${id}`, { ...payload, start: values.start, end: values.end });
        if (response?.status === 200) {
          formik.resetForm();
          onClose();
          setAction?.((pre) => !pre);
        } else {
          toast.error(tr("Failed to update task"));
        }
      } catch (e) {
        console.log(e);
      } finally {
        setIsLoding(false);
      }
    }
  };

  const fetchTaskData = async () => {
    if (id) {
      try {
        setIsLoding(true);
        let result = await getApi("api/task/view/", id);
        setFieldValue("customFields", result?.data?.customFields || {});
        setFieldValue("title", result?.data?.title);
        setFieldValue("category", normalizeTaskCategory(result?.data?.category));
        setFieldValue("description", result?.data?.description);
        setFieldValue("notes", result?.data?.notes);
        setFieldValue("assignTo", selectionValue(result?.data?.assignTo));
        setFieldValue("reminder", result?.data?.reminder);
        setFieldValue("start", result?.data?.start);
        setFieldValue("end", result?.data?.end);
        setFieldValue("backgroundColor", result?.data?.backgroundColor);
        setFieldValue("borderColor", result?.data?.borderColor);
        setFieldValue("textColor", result?.data?.textColor);
        setFieldValue("display", result?.data?.display);
        setFieldValue("url", result?.data?.url);
        setFieldValue("status", normalizeTaskStatus(result?.data?.status));
        setFieldValue("priority", normalizeTaskPriority(result?.data?.priority || result?.data?.customFields?.priority));
        setFieldValue("assignToLead", selectionValue(result?.data?.assignToLead));
        setFieldValue("assignedToUser", selectionValue(result?.data?.assignedToUser) || userId);
        // setFieldValue('allDay', result?.data?.allDay === 'Yes' ? 'Yes' : 'No')
        setFieldValue("allDay", result?.data?.allDay);

        // setIsChecked(result?.data?.allDay === 'Yes' ? true : false)
      } catch (e) {
        console.log(e);
      } finally {
        setIsLoding(false);
      }
    } else if (data) {
      setFieldValue("customFields", data?.customFields || {});
      setFieldValue("title", data?.title);
      setFieldValue("category", normalizeTaskCategory(data?.category));
      setFieldValue("description", data?.description);
      setFieldValue("notes", data?.notes);
      setFieldValue("assignTo", selectionValue(data?.assignTo));
      setFieldValue("reminder", data?.reminder);
      setFieldValue("start", data?.start);
      setFieldValue("end", data?.end);
      setFieldValue("backgroundColor", data?.backgroundColor);
      setFieldValue("borderColor", data?.borderColor);
      setFieldValue("textColor", data?.textColor);
      setFieldValue("display", data?.display);
      setFieldValue("url", data?.url);
      setFieldValue("status", normalizeTaskStatus(data?.status));
      setFieldValue("priority", normalizeTaskPriority(data?.priority || data?.customFields?.priority));
      setFieldValue("assignToLead", selectionValue(data?.assignToLead));
      setFieldValue("assignedToUser", selectionValue(data?.assignedToUser) || userId);
      setFieldValue("allDay", data?.allDay === "Yes" ? "Yes" : "No");
      setFieldValue("allDay", data?.allDay);

      // setIsChecked(data?.allDay === 'Yes' ? true : false)
    }
  };

  useEffect(() => {
    if (props.date) setFieldValue('start', props.date);
  }, [props.date, setFieldValue]);

  useEffect(() => {
    const loadRelations = async () => {
    if (view === true) {
      if (values?.category === "Contact" && assignToContactData?.length <= 0) {
        setAssignToContactData(contactData);
        // result = await getApi(isAdmin(user) ? 'api/contact/' : `api/contact/?createBy=${user._id}`)
        // setAssignToContactData(result?.data)
      } else if (values?.category === "Lead" && assignToLeadData?.length <= 0) {
        setAssignToLeadData(leadData);
      }
    } else {
      try {
        let result;
        if (
          values?.category === "Contact" &&
          assignToContactData?.length <= 0
        ) {
          result = await getApi(
            isAdmin(user)
              ? "api/contact/"
              : `api/contact/?createBy=${user._id}`
          );
          setAssignToContactData(result?.data);
        } else if (
          values?.category === "Lead" &&
          assignToLeadData?.length <= 0
        ) {
          result = await getApi(
            "api/lead/"
          );
          setAssignToLeadData(result?.data);
        }
      } catch (e) {
        console.log(e);
      }
    }
    };
    loadRelations();
  }, [view, values?.category]);

  useEffect(() => {
    if (!isAdmin(user)) return;
    const fetchAssignees = async () => {
      const result = await getApi("api/task/assignees");
      if (result?.status === 200) setAssignees(result.data || []);
    };
    fetchAssignees();
  }, [user]);

  useEffect(() => {
    if (userAction === "edit" || data) {
      fetchTaskData();
    }
    // fetchTaskData();
  }, [userAction, id, data]);

  return (
    <Modal isOpen={isOpen} size={"xl"} isCentered scrollBehavior="inside">
      {!props.from && <ModalOverlay />}
      <ModalContent className="crm-record-form" maxH={{ base: "calc(100vh - 24px)", md: "calc(100vh - 64px)" }} mx={{ base: 3, md: 0 }}>
        <ModalHeader justifyContent="space-between" display="flex">
          {userAction === "add" ? tr("Create Task") : tr("Edit Task")}

          <IconButton onClick={() => onClose(false)} icon={<CloseIcon />} />
        </ModalHeader>
        <ModalBody overflowY="auto" px={{ base: 4, md: 6 }}><ManagedFormLayout moduleName="Tasks" formik={formik}>
          {/* Contact Model  */}
          <ContactModel
            isOpen={contactModelOpen}
            data={assignToContactData}
            onClose={setContactModel}
            values={values}
            fieldName="assignTo"
            setFieldValue={setFieldValue}
          />
          {/* Lead Model  */}
          <LeadModel
            isOpen={leadModelOpen}
            data={assignToLeadData}
            onClose={setLeadModel}
            values={values}
            fieldName="assignToLead"
            setFieldValue={setFieldValue}
          />
          {isLoding ? (
            <Flex justifyContent={"center"} alignItems={"center"} width="100%">
              <Spinner />
            </Flex>
          ) : (
            <Grid templateColumns="repeat(12, 1fr)" gap={3}>
              <GridItem colSpan={{ base: 12, md: 6 }}>
                <FormLabel
                  display="flex"
                  ms="4px"
                  fontSize="sm"
                  fontWeight="500"
                  mb="8px"
                ><LocalizedText text="Title" /><Text color={"red"}>*</Text>
                </FormLabel>
                <Input
                  fontSize="sm"
                  onChange={handleChange}
                  onBlur={handleBlur}
                  value={values?.title}
                  name="title"
                  placeholder={tr("Title")}
                  fontWeight="500"
                  borderColor={
                    errors?.title && touched?.title ? "red.300" : null
                  }
                />
                <Text mb="10px" color={"red"} fontSize="sm">
                  {" "}
                  {errors?.title && touched?.title && errors?.title}
                </Text>
              </GridItem>
              <GridItem colSpan={{ base: 12, md: 6 }}>
                <FormLabel
                  display="flex"
                  ms="4px"
                  fontSize="sm"
                  fontWeight="500"
                  mb="8px"
                ><LocalizedText text="Related" /></FormLabel>
                <Select
                  data-task-select="related"
                  name="category"
                  value={values.category}
                  onChange={(e) => {
                    setFieldValue("category", e.target.value);
                    setFieldValue("assignTo", null);
                    setFieldValue("assignToLead", null);
                  }}
                  placeholder={tr("Select Category")}
                >
                  <option value="None" label={tr("None")}>{tr("None")}</option>
                  {(props?.leadContect === "contactView" || !props?.leadContect) && <option value="Contact" label={tr("Contact")}>{tr("Contact")}</option>}
                  {(props?.leadContect === "leadView" || !props?.leadContect) && <option value="Lead" label={tr("Lead")}>{tr("Lead")}</option>}
                </Select>
                <Text mb="10px" color={"red"}>
                  {" "}
                  {errors?.category && touched?.category && errors?.category}
                </Text>
              </GridItem>
              {isAdmin(user) && <GridItem colSpan={{ base: 12, md: 6 }}>
                <FormLabel display="flex" ms="4px" fontSize="sm" fontWeight="500" mb="8px">
                  <LocalizedText text="Assigned User" />
                </FormLabel>
                <AssigneeSelect
                  assignees={assignees}
                  value={selectionValue(values?.assignedToUser)}
                  name="assignedToUser"
                  onChange={handleChange}
                  fontWeight="500"
                  placeholder={tr("Select user")}
                  mb="10px"
                />
                <Text fontSize="xs" color="gray.500" mt="-6px" mb="10px">
                  <LocalizedText text="Changing the assignee delegates this task to that user." />
                </Text>
              </GridItem>}
              <GridItem
                colSpan={{ base: 12, md: values?.category === "None" ? 12 : 6 }}
              >
                <FormLabel
                  display="flex"
                  ms="4px"
                  fontSize="sm"
                  fontWeight="500"
                  mb="8px"
                ><LocalizedText text="Description" /></FormLabel>
                <Input
                  fontSize="sm"
                  onChange={handleChange}
                  onBlur={handleBlur}
                  value={values?.description}
                  name="description"
                  placeholder={tr("Description")}
                  fontWeight="500"
                  borderColor={
                    errors?.description && touched?.description
                      ? "red.300"
                      : null
                  }
                />
                <Text mb="10px" color={"red"}>
                  {" "}
                  {errors.description &&
                    touched.description &&
                    errors.description}
                </Text>
              </GridItem>
              {values?.category === "Contact" ? (
                <>
                  <GridItem colSpan={{ base: 12, md: 6 }}>
                    <FormLabel
                      display="flex"
                      ms="4px"
                      fontSize="sm"
                      fontWeight="500"
                      mb="8px"
                    ><LocalizedText text="Assign To Contact" /></FormLabel>
                    <Flex justifyContent={"space-between"}>
                      <Select
                        value={selectionValue(values?.assignTo)}
                        name="assignTo"
                        onChange={handleChange}
                        mb={
                          errors?.assignTo && touched?.assignTo
                            ? undefined
                            : "10px"
                        }
                        fontWeight="500"
                        placeholder={tr("Assign To")}
                        borderColor={
                          errors?.assignTo && touched?.assignTo
                            ? "red.300"
                            : null
                        }
                      >
                        {assignToContactData?.map((item) => {
                          return (
                            <option value={item?._id} key={item?._id}>
                              {formLabel(item) || tr('Record unavailable')}
                            </option>
                          );
                        })}
                      </Select>
                      <IconButton
                        onClick={() => setContactModel(true)}
                        ml={2}
                        fontSize="25px"
                        icon={<LiaMousePointerSolid />}
                      />
                    </Flex>
                    <Text mb="10px" color={"red"}>
                      {" "}
                      {errors?.assignTo &&
                        touched?.assignTo &&
                        errors?.assignTo}
                    </Text>
                  </GridItem>
                </>
              ) : values?.category === "Lead" ? (
                <>
                  <GridItem colSpan={{ base: 12, md: 6 }}>
                    <FormLabel
                      display="flex"
                      ms="4px"
                      fontSize="sm"
                      fontWeight="500"
                      mb="8px"
                    ><LocalizedText text="Assign To Lead" /></FormLabel>
                    <Flex justifyContent={"space-between"}>
                      <Select
                        value={selectionValue(values?.assignToLead)}
                        name="assignToLead"
                        onChange={handleChange}
                        mb={
                          errors?.assignToLead && touched?.assignToLead
                            ? undefined
                            : "10px"
                        }
                        fontWeight="500"
                        placeholder={tr("Assign To")}
                        borderColor={
                          errors?.assignToLead && touched?.assignToLead
                            ? "red.300"
                            : null
                        }
                      >
                        {assignToLeadData?.map((item) => {
                          return (
                            <option value={item?._id} key={item?._id}>
                              {formLabel(item)}
                            </option>
                          );
                        })}
                      </Select>
                      <IconButton
                        onClick={() => setLeadModel(true)}
                        ml={2}
                        fontSize="25px"
                        icon={<LiaMousePointerSolid />}
                      />
                    </Flex>
                    <Text mb="10px" color={"red"}>
                      {" "}
                      {errors?.assignToLead &&
                        touched?.assignToLead &&
                        errors?.assignToLead}
                    </Text>
                  </GridItem>
                </>
              ) : (
                ""
              )}
              <GridItem colSpan={{ base: 12 }}>
                <Checkbox
                  isChecked={values?.allDay}
                  name="allDay"
                  onChange={handleChange}
                  // onChange={(e) => {
                  //     const target = e.target.checked;
                  //     // setFieldValue('allDay', e.target.checked === true ? 'Yes' : 'No');
                  //     setIsChecked(target);
                  // }}
                ><LocalizedText text="All Day Task ?" /></Checkbox>
              </GridItem>
              <GridItem colSpan={{ base: 12, md: 6 }}>
                <FormLabel
                  display="flex"
                  ms="4px"
                  fontSize="sm"
                  fontWeight="500"
                  mb="8px"
                ><LocalizedText text="Start Date" /><Text color={"red"}>*</Text>
                </FormLabel>
                <Input
                  type={values?.allDay ? "date" : "datetime-local"}
                  fontSize="sm"
                  onChange={handleChange}
                  onBlur={handleBlur}
                  min={
                    values?.allDay
                      ? dayjs(today).format("YYYY-MM-DD")
                  : dayjs(todayTime).format("YYYY-MM-DDTHH:mm")
                  }
                  value={
                    values?.allDay
                      ? (values?.start &&
                          dayjs(values?.start).format("YYYY-MM-DD")) ||
                        null
                      : (values?.start &&
                          dayjs(values?.start).format("YYYY-MM-DDTHH:mm")) ||
                        null
                  }
                  name="start"
                  fontWeight="500"
                  borderColor={
                    errors?.start && touched?.start ? "red.300" : null
                  }
                />
                <Text mb="10px" fontSize="sm" color={"red"}>
                  {" "}
                  {errors?.start && touched?.start && errors?.start}
                </Text>
              </GridItem>
              <GridItem colSpan={{ base: 12, md: 6 }}>
                <FormLabel
                  display="flex"
                  ms="4px"
                  fontSize="sm"
                  fontWeight="500"
                  mb="8px"
                ><LocalizedText text="End Date" /></FormLabel>
                <Input
                  type={values?.allDay ? "date" : "datetime-local"}
                  min={values?.start}
                  fontSize="sm"
                  onChange={handleChange}
                  onBlur={handleBlur}
                  value={
                    values?.allDay
                      ? (values?.end &&
                          dayjs(values?.end).format("YYYY-MM-DD")) ||
                        null
                      : (values?.end &&
                          dayjs(values?.end).format("YYYY-MM-DDTHH:mm")) ||
                        null
                  }
                  name="end"
                  fontWeight="500"
                  borderColor={errors?.end && touched?.end ? "red.300" : null}
                />
                <Text mb="10px" color={"red"}>
                  {" "}
                  {errors?.end && touched?.end && errors?.end}
                </Text>
              </GridItem>
              <GridItem colSpan={{ base: 12, md: 6 }}>
                <FormLabel display="flex" ms="4px" fontSize="sm" fontWeight="500" mb="8px">
                  <LocalizedText text="Task priority" />
                </FormLabel>
                <Select
                  name="priority" onBlur={handleBlur}
                  value={normalizeTaskPriority(values?.priority)}
                  onChange={(event) => {
                    const priority = normalizeTaskPriority(event.target.value);
                    setFieldValue("priority", priority);
                    Object.entries(priorityColors[priority]).forEach(([field, color]) =>
                      setFieldValue(field, color),
                    );
                  }}
                >
                  <option value="low">{tr("Low")}</option>
                  <option value="normal">{tr("Normal")}</option>
                  <option value="high">{tr("High")}</option>
                  <option value="urgent">{tr("Urgent")}</option>
                </Select>
                <Box mt={2} mb={3} width="20px" height="20px" borderRadius="3px" bg={priorityColors[normalizeTaskPriority(values?.priority)].borderColor} role="img" aria-label={tr(normalizeTaskPriority(values?.priority))} />
              </GridItem>

              <GridItem colSpan={{ base: 12, md: 6 }}>
                <FormLabel
                  display="flex"
                  ms="4px"
                  fontSize="sm"
                  fontWeight="500"
                  mb="8px"
                ><LocalizedText text="Url" /></FormLabel>
                <Input
                  fontSize="sm"
                  onChange={handleChange}
                  onBlur={handleBlur}
                  value={values?.url}
                  name="url"
                  placeholder={tr("Enter url")}
                  fontWeight="500"
                  borderColor={errors?.url && touched?.url ? "red.300" : null}
                />
                <Text mb="10px" color={"red"}>
                  {" "}
                  {errors?.url && touched?.url && errors?.url}
                </Text>
              </GridItem>
              <GridItem colSpan={{ base: 12, md: 6 }}>
                <FormLabel
                  display="flex"
                  ms="4px"
                  fontSize="sm"
                  fontWeight="500"
                  mb="8px"
                ><LocalizedText text="Status" /></FormLabel>
                <Select
                  data-task-select="status"
                  name="status"
                  onChange={(e) => setFieldValue("status", e?.target?.value)}
                  value={normalizeTaskStatus(values?.status)}
                  style={{ fontSize: "14px" }}
                >
                  <option value="todo" label={tr("Todo")}>{tr("Todo")}</option>
                  <option value="inProgress" label={tr("In Progress")}>{tr("In Progress")}</option>
                  <option value="pending" label={tr("Pending")}>{tr("Pending")}</option>
                  <option value="onHold" label={tr("On Hold")}>{tr("On Hold")}</option>
                  <option value="completed" label={tr("Completed")}>{tr("Completed")}</option>
                </Select>
              </GridItem>
              <GridItem colSpan={{ base: 12 }}>
                <FormLabel
                  display="flex"
                  ms="4px"
                  fontSize="sm"
                  fontWeight="500"
                  mb="8px"
                ><LocalizedText text="Notes" /></FormLabel>
                <Textarea
                  resize={"none"}
                  fontSize="sm"
                  onChange={handleChange}
                  onBlur={handleBlur}
                  value={values?.notes}
                  name="notes"
                  placeholder={tr("Notes")}
                  fontWeight="500"
                  borderColor={
                    errors?.notes && touched?.notes ? "red.300" : null
                  }
                />
                <Text mb="10px" color={"red"}>
                  {" "}
                  {errors?.notes && touched?.notes && errors?.notes}
                </Text>
              </GridItem>
            </Grid>
          )}
        </ManagedFormLayout>
</ModalBody>
        <ModalFooter>
          <Button size="sm" variant="brand" onClick={handleSubmit}>
            {userAction === "add" ? tr("Save") : tr("Update")}
          </Button>
          <Button
            type="reset"
            sx={{
              marginLeft: 2,
              textTransform: "capitalize",
            }}
            variant="outline"
            colorScheme="red"
            size="sm"
            ml={2}
            onClick={() => {
              onClose(false);
              resetForm();
            }}
          ><LocalizedText text="Close" /></Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default withLocalization(AddEdit);
