import React, { useMemo } from "react";
import { buildListSearchIndex, searchListIndex } from "utils/listFilters";
import { InputGroup, InputLeftElement, Input } from "@chakra-ui/react";
import { SearchIcon } from "@chakra-ui/icons";
import { useLanguage } from "i18n";

const CustomSearchInput = ({
  allData,
  setSearchbox,
  setDisplaySearchData,
  searchbox,
  dataColumn,
  onSearch,
  setGetTagValues,
  setGopageValue,
  queryOnly = false,
}) => {
  const { t } = useLanguage();
  const index = useMemo(() => queryOnly ? null : buildListSearchIndex(allData || [], dataColumn), [allData, dataColumn, queryOnly]);
  const handleInputChange = (e) => {
    const searchTerm = e.target.value;
    setSearchbox(searchTerm);
    if (!queryOnly) {
      setDisplaySearchData(Boolean(searchTerm.trim()));
      onSearch(searchTerm.trim() ? searchListIndex(index, searchTerm) : allData || []);
    }
    setGopageValue?.(1);
  };

  return (
    <InputGroup
      className="crm-table-search"
      width={{ base: "100%", md: "min(320px, 40%)" }}
      mx={{ base: 0, md: 3 }}
      my={{ sm: "8px", md: "0" }}
    >
      <InputLeftElement
        size="sm"
        h="100%"
        pointerEvents="none"
        zIndex="0"
        children={<SearchIcon color="gray.400" />}
      />
      <Input
        type="text"
        size="sm"
        fontSize="sm"
        value={searchbox}
        onChange={handleInputChange}
        fontWeight="500"
        placeholder={t("Search...")}
        borderRadius="12px"
      />
    </InputGroup>
  );
};

export default CustomSearchInput;
