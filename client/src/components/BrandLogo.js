import { Image, useColorModeValue } from '@chakra-ui/react';

export const brandLogo = (process.env.PUBLIC_URL || '') + '/domo-logo.png';
export const brandMark = (process.env.PUBLIC_URL || '') + '/domo-mark.png';

export default function BrandLogo({ variant = 'full', className = '', sx, ...props }) {
  const isMark = variant === 'mark';
  const source = isMark ? brandMark : brandLogo;
  const logoFilter = useColorModeValue('none', 'brightness(0) invert(1)');
  return <Image objectFit="contain" borderRadius={0} {...props}
    className={`crm-brand-logo ${className}`.trim()}
    sx={sx}
    bg="transparent" p={0} filter={logoFilter} src={source} fallbackSrc={source}
    alt={isMark ? 'DOMO symbol' : 'DOMO'} />;
}
