import { Flex, Text } from "@chakra-ui/react";
import { useLanguage } from "i18n";

export default function Footer() {
  const { t } = useLanguage();
  return (
    <Flex className="crm-footer" align="center" justify="flex-end" wrap="wrap" gap="8px">
      <Text className="crm-footer__product">{t("CRM Studio")} · {t("Business workspace")}</Text>
    </Flex>
  );
}
