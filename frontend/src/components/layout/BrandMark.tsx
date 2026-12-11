import { Link } from "react-router-dom";

interface BrandMarkProps {
  onClick?: () => void;
}

export function BrandMark({ onClick }: BrandMarkProps) {
  return (
    <Link to="/" className="ts-brand" onClick={onClick}>
      <svg
        className="ts-brand-icon"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <polygon
          points="12,2 21,7 21,17 12,22 3,17 3,7"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <polyline
          points="3,7 12,12 21,7"
          stroke="currentColor"
          strokeWidth="1.4"
        />
        <line
          x1="12"
          y1="12"
          x2="12"
          y2="22"
          stroke="#F25C38"
          strokeWidth="1.6"
        />
      </svg>
      <span className="ts-brand-text">SATGUARD</span>
    </Link>
  );
}
