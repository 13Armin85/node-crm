import { formLabel } from 'utils/formValue';
import { submitEmail } from 'utils/emailSubmission';
import { LocalizedText, tr, withLocalization } from 'i18n/runtime';
import ManagedFormLayout from 'components/dynamicForm/ManagedFormLayout';
import {
  Button,
  FormLabel,
  Grid,
  GridItem,
  Input,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Radio,
  RadioGroup,
  Select,
  Stack,
  Text,
  Textarea,
  Flex,
  IconButton,
} from "@chakra-ui/react";
import { LiaMousePointerSolid } from "react-icons/lia";
import dayjs from "dayjs";
import { useFormik } from "formik";
import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { toast } from "react-toastify";
import { emailSchema } from "schema";
import { getApi } from "services/api";
import { fetchEmailTempData } from "../../../../redux/slices/emailTempSlice";
import UserModel from "components/commonTableModel/UserModel";

const AddEmailHistory = (props) => {
  const { onClose, isOpen, fetchData, setAction } = props;
  const user = JSON.parse(localStorage.getItem("user"));
  const [sendDate] = useState(() => dayjs().format("YYYY-MM-DDTHH:mm"));
  const [isLoding, setIsLoding] = useState(false);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const todayTime = new Date()?.toISOString()?.split(".")[0];
  const [data, setData] = useState([]);
  const [assignToSalesData, setAssignToSalesData] = useState([]);
  const [salesPersonsModelOpen, setSalesPersonsModelOpen] = useState(false);
  const dispatch = useDispatch();

  const initialValues = {
    opportunity: props.opportunityId,
    sender: user?._id,
    recipient: props?.lead !== true ? props?.contactEmail : props?.leadEmail,
    subject: "",
    message: "",
    createByContact: props?.id && props?.lead !== true ? props?.id : "",
    createByLead: props?.id && props?.lead === true ? props?.id : "",
    startDate: sendDate,
    type: "message",
    html: "",
    createBy: user?._id,
    salesAgent: user?.role === "user" ? user?._id : "",
  };

  const formik = useFormik({
    initialValues: initialValues,
    validationSchema: emailSchema,
    enableReinitialize: true,
    onSubmit: async (submittedValues, helpers) => { await AddData(submittedValues, helpers); },
  });
  const {
    errors,
    touched,
    values,
    handleBlur,
    handleChange,
    handleSubmit,
    setFieldValue,
  } = formik;

  const AddData = async (submittedValues, helpers) => {
    setIsLoding(true);
    try {
      if (await submitEmail(submittedValues, helpers)) {
        props?.onClose();
        fetchData?.(1);
      }
    } finally { setIsLoding(false); }
  };
  const fetchEmailTemp = async () => {
    setTemplatesLoading(true);
    try {
      const result = await dispatch(fetchEmailTempData());
      if (result?.payload?.status === 200 && Array.isArray(result.payload.data)) {
        setData(result.payload.data);
      } else {
        toast.error(tr('Failed to fetch data'));
      }
    } catch (_) { toast.error(tr('Failed to fetch data')); }
    finally { setTemplatesLoading(false); }
  };

  const fetchUsersData = async () => {
    setIsLoding(true);
    try {
      let result = await getApi("api/user/options");

      let salesPersons =
        result?.data?.filter((userData) => userData?.role === "user") || [];
      setAssignToSalesData(salesPersons);
    } catch (error) {
      console.error("Failed to fetch users data:", error);
    } finally {
      setIsLoding(false);
    }
  };

  useEffect(() => {
    if (values?.type === "template" && data.length === 0 && !templatesLoading) fetchEmailTemp();
  }, [values?.type]);

  useEffect(() => {
    fetchUsersData();
  }, []);

  // useEffect(() => {
  //    if (props.id && props.lead !== true) {
  //         setFieldValue('createByContact', props.id);
  //     } else if (props.id && props.lead === true) {
  //         setFieldValue('createByLead', props.id);
  //     }
  // }, [props.id, props.lead])

  return (
    <Modal onClose={onClose} isOpen={isOpen} isCentered>
      <ModalOverlay />
      <ModalContent className="crm-record-form crm-email-form">
        <ModalHeader><LocalizedText text="Send Email" /></ModalHeader>
        <ModalCloseButton />
        <ModalBody><ManagedFormLayout moduleName="Emails" formik={formik}>
          {/* User Model for sales person */}
          <UserModel
            onClose={() => setSalesPersonsModelOpen(false)}
            isOpen={salesPersonsModelOpen}
            fieldName={"salesAgent"}
            setFieldValue={setFieldValue}
            data={assignToSalesData}
            isLoding={isLoding}
            setIsLoding={setIsLoding}
          />

          <Grid templateColumns="repeat(12, 1fr)" gap={3}>
            <GridItem colSpan={{ base: 12 }}>
              <FormLabel
                display="flex"
                ms="4px"
                fontSize="sm"
                fontWeight="500"
                mb="8px"
              ><LocalizedText text="Recipient" /><Text color={"red"}>*</Text>
              </FormLabel>
              <Input
                fontSize="sm"
                onChange={handleChange}
                onBlur={handleBlur}
                value={values?.recipient}
                name="recipient"
                disabled
                placeholder={tr("Recipient")}
                fontWeight="500"
                borderColor={
                  errors?.recipient && touched?.recipient ? "red.300" : null
                }
              />
              <Text fontSize="sm" mb="10px" color={"red"}>
                {" "}
                {errors?.recipient && touched?.recipient && errors?.recipient}
              </Text>
            </GridItem>
            <GridItem colSpan={{ base: 12 }}>
              <FormLabel
                display="flex"
                ms="4px"
                fontSize="sm"
                fontWeight="500"
                mb="8px"
              ><LocalizedText text="Subject" /><Text color={"red"}>*</Text>
              </FormLabel>
              <Input
                fontSize="sm"
                placeholder={tr("Enter subject")}
                onChange={handleChange}
                onBlur={handleBlur}
                value={values?.subject}
                name="subject"
                fontWeight="500"
                borderColor={
                  errors?.subject && touched?.subject ? "red.300" : null
                }
              />
              <Text fontSize="sm" mb="10px" color={"red"}>
                {" "}
                {errors?.subject && touched?.subject && errors?.subject}
              </Text>
            </GridItem>
            <GridItem colSpan={{ base: 12 }}>
              <FormLabel
                display="flex"
                ms="4px"
                fontSize="sm"
                fontWeight="500"
                mb="8px"
              ><LocalizedText text="Start Date" />
              </FormLabel>
              <Input
                type="datetime-local"
                fontSize="sm"
                onChange={handleChange}
                onBlur={handleBlur}
                min={dayjs(todayTime).format("YYYY-MM-DDTHH:mm")}
                value={values?.startDate}
                name="startDate"
                fontWeight="500"
                borderColor={
                  errors?.startDate && touched?.startDate ? "red.300" : null
                }
              />
              <Text fontSize="sm" mb="10px" color={"red"}>
                {" "}
                {errors?.startDate && touched?.startDate && errors?.startDate}
              </Text>
            </GridItem>
            <GridItem colSpan={{ base: 12 }}>
              <FormLabel
                display="flex"
                ms="4px"
                fontSize="sm"
                fontWeight="500"
                mb="8px"
              ><LocalizedText text="Assign To Sales Agent" />
              </FormLabel>
              <Flex justifyContent={"space-between"}>
                <Select
                  value={values?.salesAgent}
                  name="salesAgent"
                  onChange={handleChange}
                  mb={
                    errors?.salesAgent && touched?.salesAgent
                      ? undefined
                      : "10px"
                  }
                  fontWeight="500"
                  placeholder={tr("Assign To Sales Agent")}
                  borderColor={
                    errors?.salesAgent && touched?.salesAgent ? "red.300" : null
                  }
                >
                  {assignToSalesData?.map((item) => {
                    return (
                      <option
                        value={item?._id}
                        key={item?._id}
                      >{formLabel(item)}</option>
                    );
                  })}
                </Select>
                <IconButton
                  onClick={() => setSalesPersonsModelOpen(true)}
                  ml={2}
                  fontSize="25px"
                  icon={<LiaMousePointerSolid />}
                />
              </Flex>
              <Text fontSize="sm" mb="10px" color={"red"}>
                {" "}
                {errors?.salesAgent &&
                  touched?.salesAgent &&
                  errors?.salesAgent}
              </Text>
            </GridItem>
            <GridItem colSpan={{ base: 12 }}>
              <FormLabel
                display="flex"
                ms="4px"
                fontSize="sm"
                fontWeight="500"
                mb="8px"
              ><LocalizedText text="Message" /></FormLabel>
              <RadioGroup
                onChange={(e) => {
                  setFieldValue("type", e);
                }}
                value={values?.type}
              >
                <Stack direction="row">
                  <Radio value="message"><LocalizedText text="Message" /></Radio>
                  <Radio value="template"><LocalizedText text="Template" /></Radio>
                </Stack>
              </RadioGroup>
            </GridItem>
            <GridItem colSpan={{ base: 12 }} className="crm-email-content">
              {values?.type === "message" ? (
                <>
                  <Textarea
                    resize={"none"}
                    fontSize="sm"
                    placeholder={tr("Enter Message")}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    value={values?.message}
                    name="message"
                    fontWeight="500"
                    borderColor={
                      errors?.message && touched?.message ? "red.300" : null
                    }
                  />
                  <Text fontSize="sm" mb="10px" color={"red"}>
                    {" "}
                    {errors?.message && touched?.message && errors?.message}
                  </Text>
                </>
              ) : (
                <Select
                  // value={values.assignTo}
                  name="html"
                  isDisabled={templatesLoading}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  value={values?.html}
                  fontWeight="500"
                  placeholder={tr(templatesLoading ? "estate.loading" : "Select Template")}
                  // borderColor={errors.assignTo && touched.assignTo ? "red.300" : null}
                >
                  {data?.map((item) => {
                    return (
                      <option value={item?.html} key={item._id}>
                        {item?.templateName}
                      </option>
                    );
                  })}
                </Select>
              )}
            </GridItem>
          </Grid>
        </ManagedFormLayout>
</ModalBody>
        <ModalFooter>
          <Button
            size="sm"
            variant="brand"
            onClick={handleSubmit}
            isLoading={isLoding}
            disabled={isLoding || (values.type === "template" && templatesLoading)}
          >
            {tr("Save")}
          </Button>
          <Button
            sx={{
              marginLeft: 2,
              textTransform: "capitalize",
            }}
            variant="outline"
            colorScheme="red"
            size="sm"
            onClick={() => {
              formik.resetForm();
              onClose();
            }}
          ><LocalizedText text="Close" /></Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default withLocalization(AddEmailHistory);
