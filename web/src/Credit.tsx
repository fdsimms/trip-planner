/** Who found a place or a driving time. Both have to be named wherever what they found is shown. */
export const Credit = ({ inside = "p" }: { inside?: "p" | "li" }) => {
  const Tag = inside;
  return <Tag className="credit soft"><span>Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a></span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></Tag>;
};
