"use client";

const SIDEBAR_ITEMS = [
  { icon: "◉", label: "Overview", id: "overview" },
  { icon: "◎", label: "Threat Map", id: "threats" },
  { icon: "▤", label: "Neural Logs", id: "logs" },
  { icon: "⬡", label: "Device Hub", id: "devices" },
  { icon: "⚙", label: "Config", id: "config" },
];

interface SidebarProps {
  activeItem?: string;
  onItemClick?: (id: string) => void;
}

export default function Sidebar({ activeItem = "overview", onItemClick }: SidebarProps) {
  return (
    <nav style={styles.sidebar}>
      {/* Logo */}
      <div style={styles.logo}>
        <span style={styles.logoText}>N</span>
      </div>

      {/* Nav items */}
      <div style={styles.navList}>
        {SIDEBAR_ITEMS.map((item) => {
          const isActive = activeItem === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onItemClick?.(item.id)}
              style={{
                ...styles.navItem,
                background: isActive ? "var(--surface-active)" : "transparent",
                color: isActive ? "var(--cyan)" : "var(--text-tertiary)",
              }}
              title={item.label}
            >
              <span style={{ fontSize: "18px" }}>{item.icon}</span>
            </button>
          );
        })}
      </div>

      {/* Bottom */}
      <div style={styles.bottomSection}>
        <div style={styles.statusPill}>
          <div
            className="status-dot normal"
            style={{ width: 6, height: 6 }}
          />
        </div>
      </div>
    </nav>
  );
}

const styles: Record<string, React.CSSProperties> = {
  sidebar: {
    width: "64px",
    height: "100vh",
    position: "sticky",
    top: 0,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    padding: "20px 0",
    background: "var(--surface-1)",
    backdropFilter: "var(--blur-glass)",
    WebkitBackdropFilter: "var(--blur-glass)",
    borderRight: "1px solid var(--border-glass)",
    zIndex: 50,
  },
  logo: {
    width: "36px",
    height: "36px",
    borderRadius: "10px",
    background: "linear-gradient(135deg, var(--cyan), rgba(0, 229, 255, 0.4))",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: "32px",
  },
  logoText: {
    fontFamily: "var(--font-sans)",
    fontWeight: 700,
    fontSize: "16px",
    color: "var(--void)",
  },
  navList: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    flex: 1,
  },
  navItem: {
    width: "40px",
    height: "40px",
    borderRadius: "10px",
    border: "none",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "all 0.2s ease",
    fontFamily: "var(--font-sans)",
  },
  bottomSection: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "12px",
  },
  statusPill: {
    width: "36px",
    height: "36px",
    borderRadius: "10px",
    background: "var(--surface-2)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
};
