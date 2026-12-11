import { Link } from 'react-router-dom';
import { IconTile } from './Icon';

export interface LaunchItem {
  to: string;
  icon: string;
  color: string;
  name: string;
  /** A few characters under the name: "3 active". Left out when there is nothing to say. */
  note?: string | false;
}

/** The rest of the app as a quiet grid: an icon, a name, and a figure only where there is one. */
export function Launch({ items, label }: { items: LaunchItem[]; label: string }) {
  return (
    <nav className="launch" aria-label={label}>
      {items.map((i) => (
        <Link key={i.to} to={i.to} className="launch-item">
          <IconTile name={i.icon} color={i.color} size="lg" />
          <span className="launch-name">{i.name}</span>
          {i.note && <span className="launch-note">{i.note}</span>}
        </Link>
      ))}
    </nav>
  );
}
