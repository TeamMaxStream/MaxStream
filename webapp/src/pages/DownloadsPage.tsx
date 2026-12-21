import { useEffect, useState } from "react";
import {
  canCancelDownloadTask,
  canRetryDownloadTask,
  cancelDownloadTask,
  clearFinishedDownloads,
  getDownloadTasks,
  retryDownloadTask,
  subscribeDownloadTasks,
  type DownloadTask,
} from "../lib/download";

function statusLabel(task: DownloadTask): string {
  switch (task.status) {
    case "downloading":
      return "Downloading";
    case "completed":
      return "Completed";
    case "started":
      return "Sent to browser";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
    case "interrupted":
      return "Interrupted";
    default:
      return "Queued";
  }
}

export default function DownloadsPage() {
  const [tasks, setTasks] = useState<DownloadTask[]>(getDownloadTasks());

  useEffect(() => {
    const refresh = () => setTasks(getDownloadTasks());
    refresh();
    return subscribeDownloadTasks(refresh);
  }, []);

  return (
    <div className="history-page">
      <div className="page-heading">
        <h1>Downloads</h1>
        <p>Files downloading now and files downloaded before.</p>
      </div>

      {tasks.length === 0 ? (
        <div className="empty-state">
          <p>No downloads yet. Start a download from a title page.</p>
        </div>
      ) : (
        <>
          <div className="row-head">
            <h2>
              {tasks.length} item{tasks.length === 1 ? "" : "s"}
            </h2>
            <button
              type="button"
              className="text-button danger"
              onClick={() => {
                clearFinishedDownloads();
                setTasks(getDownloadTasks());
              }}
            >
              Clear finished
            </button>
          </div>
          <div className="history-list">
            {tasks
              .slice()
              .reverse()
              .map((task) => (
                <div className="history-card" key={task.id}>
                  <div className="history-info" style={{ width: "100%" }}>
                    <div className="history-title-row">
                      <span className="history-title">{task.filename}</span>
                      <span className="history-when">{statusLabel(task)}</span>
                    </div>
                    <p className="history-episode">
                      {task.kind === "video" ? "Video" : "Subtitle"}
                      {task.detail ? ` · ${task.detail}` : ""}
                      {task.error ? ` · ${task.error}` : ""}
                    </p>
                    {(task.status === "downloading" || task.status === "queued") && (
                      <div className="history-progress">
                        <span style={{ width: `${Math.round(task.progress * 100)}%` }} />
                      </div>
                    )}
                    <div className="row-actions" style={{ marginTop: 8 }}>
                      {(task.status === "downloading" ||
                        task.status === "queued" ||
                        task.status === "started") && (
                          <button
                            type="button"
                            className="button secondary small"
                            onClick={() => {
                              cancelDownloadTask(task.id);
                              setTasks(getDownloadTasks());
                            }}
                          >
                            Cancel
                          </button>
                        )}
                      {(task.status === "failed" ||
                        task.status === "cancelled" ||
                        task.status === "interrupted") &&
                        canRetryDownloadTask(task.id) && (
                          <button
                            type="button"
                            className="button secondary small"
                            onClick={async () => {
                              await retryDownloadTask(task.id);
                              setTasks(getDownloadTasks());
                            }}
                          >
                            Retry
                          </button>
                        )}
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </>
      )}
    </div>
  );
}
