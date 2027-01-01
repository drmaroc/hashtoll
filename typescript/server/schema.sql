-- SPDX-License-Identifier: Apache-2.0
--
-- The table of used hashtoll challenges (PostgresUsedAnswers), the same as the Spring Boot starter's. It holds no
-- personal data: a challenge's signature and when its mark may be forgotten. Rows are deleted after that.

create table hashtoll_used_answer (
    signature  char(64)                 not null,
    expires_at timestamp with time zone not null,
    constraint hashtoll_used_answer_pk primary key (signature)
);

create index hashtoll_used_answer_expires_at on hashtoll_used_answer (expires_at);
