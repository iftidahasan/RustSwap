use chrono::{DateTime, Utc};
use dashmap::DashMap;
use serde::Serialize;
use tokio::sync::broadcast;
use uuid::Uuid;

use crate::pipeline::SwapReport;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum JobStatus {
    Queued,
    Running,
    Completed,
    Failed,
}

#[derive(Debug, Clone, Serialize)]
pub struct JobRecord {
    pub id: String,
    pub status: JobStatus,
    pub progress: u8,
    pub stage: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub report: Option<SwapReport>,
    pub result_data_url: Option<String>,
    pub error: Option<String>,
}

pub struct JobStore {
    records: DashMap<String, JobRecord>,
    channels: DashMap<String, broadcast::Sender<JobRecord>>,
}

impl JobStore {
    pub fn new() -> Self {
        Self {
            records: DashMap::new(),
            channels: DashMap::new(),
        }
    }

    pub fn create(&self) -> (String, JobRecord) {
        let id = Uuid::new_v4().to_string();
        let now = Utc::now();
        let record = JobRecord {
            id: id.clone(),
            status: JobStatus::Queued,
            progress: 5,
            stage: "queued".to_string(),
            created_at: now,
            updated_at: now,
            report: None,
            result_data_url: None,
            error: None,
        };
        let (tx, _) = broadcast::channel(16);
        self.channels.insert(id.clone(), tx);
        self.records.insert(id.clone(), record.clone());
        (id, record)
    }

    pub fn get(&self, id: &str) -> Option<JobRecord> {
        self.records.get(id).map(|r| r.value().clone())
    }

    pub fn subscribe(&self, id: &str) -> Option<broadcast::Receiver<JobRecord>> {
        self.channels.get(id).map(|tx| tx.value().subscribe())
    }

    pub fn update<F: FnOnce(&mut JobRecord)>(&self, id: &str, f: F) {
        if let Some(mut entry) = self.records.get_mut(id) {
            f(entry.value_mut());
            entry.value_mut().updated_at = Utc::now();
            let snapshot = entry.value().clone();
            if let Some(tx) = self.channels.get(id) {
                let _ = tx.send(snapshot);
            }
        }
    }
}
