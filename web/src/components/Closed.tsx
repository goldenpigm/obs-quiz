interface ClosedProps {
  title?: string;
  detail?: string;
}

export function Closed({ title = '🚪 ห้องนี้ถูกปิดแล้ว', detail }: ClosedProps) {
  return (
    <div style="position:fixed;inset:0;display:grid;place-items:center;text-align:center;font:800 5vh Prompt,Tahoma,sans-serif;color:#fff;background:#120b3a">
      <div>
        {title}
        {detail && (
          <>
            <br />
            <small style="font-size:.4em;font-weight:600;color:#b9b3e6">{detail}</small>
          </>
        )}
      </div>
    </div>
  );
}
