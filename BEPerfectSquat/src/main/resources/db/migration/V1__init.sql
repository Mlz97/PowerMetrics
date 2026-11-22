-- Initial schema, taken from what Hibernate generated for the entities in domain/entity.
-- Hibernate only validates it (ddl-auto=validate): any later entity change needs a new V<n>__*.sql.
-- Kept to SQL that both PostgreSQL and H2 (tests) accept.

create sequence analysis_session_seq start with 1 increment by 50;
create sequence jump_detail_seq start with 1 increment by 50;
create sequence rep_detail_seq start with 1 increment by 50;
create sequence video_seq start with 1 increment by 50;

create table analysis_session (
    id bigint not null,
    state varchar(255) check (state in ('WAITING','UPLOADINGVIDEO','VIDEOUPLOADED','PROCESSING','FINISHED','ERROR')),
    exercise_type varchar(255) check (exercise_type in ('SQUAT','VERTICAL_JUMP')),
    created_at timestamp(6),
    user_id bigint,
    owner_id varchar(36),
    total_reps integer,
    valid_reps integer,
    estimated_rm float(53),
    fatigue_index float(53),
    avg_concentric_velocity float(53),
    weight_kg float(53),
    body_weight_kg float(53),
    height_cm float(53),
    video_fps float(53),
    low_fps_warning boolean,
    total_jumps integer,
    best_jump_height_cm float(53),
    avg_jump_height_cm float(53),
    peak_power_w float(53),
    constraint pk_analysis_session primary key (id)
);

create table video (
    id bigint not null,
    session_id bigint,
    file_path varchar(255),
    processed_file_path varchar(255),
    uploaded_at timestamp(6),
    constraint pk_video primary key (id),
    constraint uk_video_session unique (session_id),
    constraint fk_video_session foreign key (session_id) references analysis_session (id)
);

create table rep_detail (
    id bigint not null,
    session_id bigint,
    rep_number integer,
    min_knee_angle float(53),
    min_hip_angle float(53),
    concentric_velocity float(53),
    valid boolean,
    constraint pk_rep_detail primary key (id),
    constraint fk_rep_detail_session foreign key (session_id) references analysis_session (id)
);

create table jump_detail (
    id bigint not null,
    session_id bigint,
    jump_number integer,
    flight_time float(53),
    height_flight_cm float(53),
    height_displacement_cm float(53),
    countermovement_depth_cm float(53),
    min_knee_angle float(53),
    takeoff_velocity float(53),
    peak_power_w float(53),
    constraint pk_jump_detail primary key (id),
    constraint fk_jump_detail_session foreign key (session_id) references analysis_session (id)
);

-- Sessions are listed by their anonymous owner (pwr_cid cookie)
create index ix_analysis_session_owner on analysis_session (owner_id);
create index ix_rep_detail_session on rep_detail (session_id);
create index ix_jump_detail_session on jump_detail (session_id);
