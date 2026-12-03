import type { FC } from 'react';
import { ShieldCheck, UserCheck } from 'lucide-react';
import { DEMO_ACCOUNTS } from '../../mock';
import './demo.css';

interface DemoAccountsPanelProps {
  onPick: (email: string, password: string) => void;
}

export const DemoAccountsPanel: FC<DemoAccountsPanelProps> = ({ onPick }) => {
  return (
    <section className="demo-accounts-card" aria-label="Tài khoản Demo">
      <div className="demo-accounts-card__header">
        <span className="demo-accounts-card__title">
          <ShieldCheck size={15} strokeWidth={1.9} color="#0066FF" />
          <span>Tài khoản dùng thử (Offline Demo)</span>
        </span>
        <span className="demo-accounts-card__badge">Không cần Backend</span>
      </div>

      <div className="demo-accounts-card__list">
        {DEMO_ACCOUNTS.map((acc) => (
          <div key={acc.id} className="demo-account-row">
            <div className="demo-account-row__info">
              <div className="demo-account-row__role">{acc.roleLabel}</div>
              <div className="demo-account-row__creds">
                {acc.email} / {acc.password}
              </div>
              <div className="demo-account-row__desc">{acc.description}</div>
            </div>
            <button
              type="button"
              className="demo-account-row__btn"
              onClick={() => onPick(acc.email, acc.password)}
            >
              <UserCheck size={13} strokeWidth={2} />
              <span>Dùng tài khoản này</span>
            </button>
          </div>
        ))}
      </div>
    </section>
  );
};
