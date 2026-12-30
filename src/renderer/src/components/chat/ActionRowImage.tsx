import type { ListRow } from "@swaff-y/thunder-core";
import SignedImage from "../shared/SignedImage";
import { useActionImages } from "./useActionImages";

/**
 * TD-058 fills TD-057's row slot: the thumbnail is fetched by id like
 * every other picture in the chat, so a restored transcript shows live
 * images rather than the presigned URLs the action never carried.
 */
export default function ActionRowImage({ row }: { row: ListRow }): React.JSX.Element | null {
  const { slides } = useActionImages(row.image);
  const url = slides.find((slide) => slide.url !== undefined)?.url;
  if (url === undefined) return null;

  // The url is signed, so a row left open past its expiry leaves the slot empty (TD-151).
  return (
    <>
      <SignedImage className="card-list-thumb" src={url} alt="" fallback={null} />
      <style>{`
        .card-list-thumb {
          height: 100%;
          object-fit: cover;
          width: 100%;
        }
      `}</style>
    </>
  );
}
