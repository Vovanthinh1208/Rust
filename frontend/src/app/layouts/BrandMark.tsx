import { Link } from 'react-router';

export const BrandMark = () => (
  <Link to="/" className="text-ink flex items-center gap-2 font-semibold">
    <img src="/favicon.svg" alt="" className="size-7" />
    <span>AxumKit Console</span>
  </Link>
);
