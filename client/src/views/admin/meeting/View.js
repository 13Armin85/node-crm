import { formLabel } from 'utils/formValue';
import WorkspaceInformation, { LegacyInformationOnly } from 'components/record/WorkspaceInformation';
import AddMeeting from './components/Addmeeting';
import { isAdmin } from 'roles';
import { LocalizedText, tr, withLocalization } from 'i18n/runtime';
import {
  Box,
  Button,
  Flex,
  Grid,
  GridItem,
  Heading,
  Text,
} from "@chakra-ui/react";
import Card from "components/card/Card";
import { HSeparator } from "components/separator/Separator";
import Spinner from "components/spinner/Spinner";
import moment from "moment";
import { useEffect, useState } from "react";
import { IoIosArrowBack } from "react-icons/io";
import { Link, useNavigate, useParams } from "react-router-dom";
import { HasAccess } from "../../../redux/accessUtils";
import { getApi } from "services/api";
import { DeleteIcon } from "@chakra-ui/icons";
import { deleteApi } from "services/api";
import CommonDeleteModel from "components/commonDeleteModel";
import { FaFilePdf } from "react-icons/fa";
import html2pdf from "html2pdf.js";
const View = () => {
  const param = useParams();
  const [editing, setEditing] = useState(false);

  const [data, setData] = useState();
  const [deleteMany, setDeleteMany] = useState(false);
  const user = JSON.parse(localStorage.getItem("user"));
  const [isLoding, setIsLoding] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const params = useParams();

  const fetchData = async () => {
    setIsLoding(true);
    let response = await getApi("api/meeting/view/", param?.id);
    setData(response?.data);
    setIsLoding(false);
  };

  useEffect(() => {
    fetchData();
  }, []);

  const generatePDF = () => {
    setLoading(true);
    const element = document.getElementById("reports");
    const hideBtn = document.getElementById("hide-btn");
    if (element) {
      hideBtn.style.display = "none";
      html2pdf()
        .from(element)
        .set({
          margin: [0, 0, 0, 0],
          filename: `Meeting_Details_${moment().format("DD-MM-YYYY")}.pdf`,
          image: { type: "jpeg", quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, allowTaint: true },
          jsPDF: { unit: "in", format: "letter", orientation: "portrait" },
        })
        .save()
        .then(() => {
          setLoading(false);
          hideBtn.style.display = "";
        });
      // }, 500);
    } else {
      console.error("Element with ID 'reports' not found.");
      setLoading(false);
    }
  };

  const handleDeleteMeeting = async (ids) => {
    try {
      setIsLoding(true);
      let response = await deleteApi("api/meeting/delete/", params?.id);
      if (response?.status === 200) {
        setDeleteMany(false);
        navigate(-1);
      }
    } catch (error) {
      console.log(error);
    } finally {
      setIsLoding(false);
    }
  };

  const [permission, contactAccess, leadAccess] = HasAccess([
    "Meetings",
    "Contacts",
    "Leads",
  ]);

  return (
    <>
      {isLoding ? (
        <Flex justifyContent={"center"} alignItems={"center"} width="100%">
          <Spinner />
        </Flex>
      ) : (
        <>
          <Grid templateColumns="repeat(4, 1fr)" gap={3} id="reports">
            <GridItem colSpan={{ base: 4 }}>
              <Heading size="lg" m={3}>
                {data?.agenda || ""}
              </Heading>
            </GridItem>
            <GridItem colSpan={{ base: 4 }}>
              <Card>
                <Grid gap={4}>
                  <GridItem colSpan={2}>
                    <Box>
                      <Flex justifyContent={"space-between"}>
                        <Heading size="md" mb={3}><LocalizedText text="Meeting Details" /></Heading>
                        <Box id="hide-btn">
                          {permission?.update && <Button size="sm" me={2} onClick={() => setEditing(true)}><LocalizedText text="Edit" /></Button>}
                          <Button
                            leftIcon={<FaFilePdf />}
                            size="sm"
                            variant="brand"
                            onClick={generatePDF}
                            disabled={loading}
                          >
                            {loading ? tr("Please Wait...") : tr("Print as PDF")}
                          </Button>
                          <Button
                            leftIcon={<IoIosArrowBack />}
                            size="sm"
                            variant="brand"
                            onClick={() => navigate(-1)}
                            style={{ marginLeft: 10 }}
                          ><LocalizedText text="Back" /></Button>
                        </Box>
                      </Flex>
                      <HSeparator />
                    </Box>
                  </GridItem>
                  <WorkspaceInformation><GridItem colSpan={{ base: 2, md: 1 }}>
                    <Text
                      fontSize="sm"
                      fontWeight="bold"
                      color={"blackAlpha.900"}
                    >
                      {" "}<LocalizedText text="Agenda" />{" "}
                    </Text>
                    <Text>{data?.agenda ? data?.agenda : " - "}</Text>
                  </GridItem>
                  <GridItem colSpan={{ base: 2, md: 1 }}>
                    <Text
                      fontSize="sm"
                      fontWeight="bold"
                      color={"blackAlpha.900"}
                    >
                      {" "}<LocalizedText text="Created By" />{" "}
                    </Text>
                    <Text>
                      {data?.createdByName ? data?.createdByName : " - "}
                    </Text>
                  </GridItem>

                  <GridItem colSpan={{ base: 2, md: 1 }}>
                    <Text
                      fontSize="sm"
                      fontWeight="bold"
                      color={"blackAlpha.900"}
                    >
                      {" "}<LocalizedText text="DateTime" />{" "}
                    </Text>
                    <Text>
                      {" "}
                      {data?.dateTime
                        ? moment(data?.dateTime).format("DD-MM-YYYY  h:mma ")
                        : " - "}{" "}
                      [{data?.dateTime ? moment(data?.dateTime).toNow() : " - "}
                      ]
                    </Text>
                  </GridItem>
                  <GridItem colSpan={{ base: 2, md: 1 }}>
                    <Text
                      fontSize="sm"
                      fontWeight="bold"
                      color={"blackAlpha.900"}
                    >
                      {" "}<LocalizedText text="Timestamp" />{" "}
                    </Text>
                    <Text>
                      {" "}
                      {data?.timestamp
                        ? moment(data?.timestamp).format("DD-MM-YYYY  h:mma ")
                        : " - "}{" "}
                      [
                      {data?.timestamp
                        ? moment(data?.timestamp).toNow()
                        : " - "}
                      ]
                    </Text>
                  </GridItem>
                  <GridItem colSpan={{ base: 2, md: 1 }}>
                    <Text
                      fontSize="sm"
                      fontWeight="bold"
                      color={"blackAlpha.900"}
                    >
                      {" "}<LocalizedText text="Location" />{" "}
                    </Text>
                    <Text>{data?.location ? data?.location : " - "}</Text>
                  </GridItem>
                  <GridItem colSpan={{ base: 2, md: 1 }}>
                    <Text
                      fontSize="sm"
                      fontWeight="bold"
                      color={"blackAlpha.900"}
                    >
                      {" "}<LocalizedText text="Notes" />{" "}
                    </Text>
                    <Text>{data?.notes ? data?.notes : " - "}</Text>
                  </GridItem>
                  <GridItem colSpan={{ base: 2, md: 1 }}>
                    <Text
                      fontSize="sm"
                      fontWeight="bold"
                      color={"blackAlpha.900"}
                    >
                      {" "}<LocalizedText text="Attendes" />{" "}
                    </Text>
                    {data?.related === "Contact" && contactAccess?.view
                      ? data?.attendes &&
                        data?.attendes?.map((item) => {
                          return (
                            <Link to={`/contactView/${item?._id}`}>
                              <Text
                                color="brand.600"
                                sx={{
                                  "&:hover": {
                                    color: "blue.500",
                                    textDecoration: "underline",
                                  },
                                }}
                              >
                                {formLabel(item)}
                              </Text>
                            </Link>
                          );
                        })
                      : data?.related === "Lead" && leadAccess?.view
                        ? data?.attendesLead &&
                          data?.attendesLead?.map((item) => {
                            return (
                              <Link to={`/leadView/${item?._id}`}>
                                <Text
                                  color="brand.600"
                                  sx={{
                                    "&:hover": {
                                      color: "blue.500",
                                      textDecoration: "underline",
                                    },
                                  }}
                                >
                                  {formLabel(item)}
                                </Text>
                              </Link>
                            );
                          })
                        : data?.related === "contact"
                          ? data?.attendes &&
                            data?.attendes?.map((item) => {
                              return (
                                <Text color="blackAlpha.900">
                                  {formLabel(item)}
                                </Text>
                              );
                            })
                          : data?.related === "lead"
                            ? data?.attendesLead &&
                              data?.attendesLead?.map((item) => {
                                return (
                                  <Text color="blackAlpha.900">
                                    {formLabel(item)}
                                  </Text>
                                );
                              })
                            : "-"}
                  </GridItem></WorkspaceInformation>
                  {/* <Grid templateColumns={'repeat(2, 1fr)'} gap={4} id="reports">

                                    </Grid> */}
                </Grid>
              </Card>
            </GridItem>
          </Grid>
          {(isAdmin(user) ||
            permission?.update ||
            permission?.delete) && (
            <Card mt={3}>
              <Grid templateColumns="repeat(6, 1fr)" gap={1}>
                <GridItem colStart={6}>
                  <Flex justifyContent={"right"}>
                    {isAdmin(user) || permission?.delete ? (
                      <Button
                        size="sm"
                        style={{ background: "red.800" }}
                        onClick={() => setDeleteMany(true)}
                        leftIcon={<DeleteIcon />}
                        colorScheme="red"
                      ><LocalizedText text="Delete" /></Button>
                    ) : (
                      ""
                    )}
                  </Flex>
                </GridItem>
              </Grid>
            </Card>
          )}
        </>
      )}
      {/* Delete model */}
      <AddMeeting isOpen={editing} onClose={() => setEditing(false)} editId={param.id} fetchData={fetchData} />
      <CommonDeleteModel
        isOpen={deleteMany}
        onClose={() => setDeleteMany(false)}
        type="Meetings"
        handleDeleteData={handleDeleteMeeting}
        ids={params?.id}
      />
    </>
  );
};

export default withLocalization(View);
