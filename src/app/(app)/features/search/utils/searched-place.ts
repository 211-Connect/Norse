export const searchedPlaceOf = ({
  v2,
  region,
  urlRegion,
  typedAddress,
  v2Point,
  v1Point,
  userCoords,
}: {
  v2: boolean | undefined;
  region: string | null | undefined;
  urlRegion: string | null | undefined;
  typedAddress: object | null | undefined;
  v2Point: number[] | null;
  v1Point: number[] | null;
  userCoords: number[];
}) => {
  const isArea = Boolean(region || (v2 && !typedAddress && urlRegion));

  return {
    point: v2 ? v2Point : v1Point,
    person: v2 && !isArea ? (v2Point ?? userCoords) : null,
    isArea,
  };
};
