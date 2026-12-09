-- ข้อมูลตัวอย่าง: แผนก QC & Training รอบ ต.ค. 2569 (ไม่จำเป็นต้องรัน ใช้ลองระบบเท่านั้น)
begin;
insert into employee(id, code, name, start_date) values (md5('kpim-e1')::uuid, 'EMP-0101', 'วันชัย วิเศษชาติ', '2025-01-01'), (md5('kpim-e2')::uuid, 'EMP-0102', 'สุรีรัตน์ นึกสม', '2025-03-01'), (md5('kpim-e3')::uuid, 'EMP-0103', 'รัตนา ผ่องอำไพ', '2026-10-15'), (md5('kpim-e4')::uuid, 'EMP-0104', 'สวรินทร์ อุดมประสิทธิ์', '2025-06-01'), (md5('kpim-e5')::uuid, 'EMP-0105', 'พัทธวรรณ เต็มราม', '2025-02-01') on conflict (code) do nothing;
insert into org_unit(id, name, type_id, parent_id, head_id) values (md5('kpim-u1')::uuid, 'ME RICH 24', (select id from unit_type where name = 'บริษัท'), null, null), (md5('kpim-u2')::uuid, 'แผนก QC & Training', (select id from unit_type where name = 'แผนก'), md5('kpim-u1')::uuid, md5('kpim-e1')::uuid), (md5('kpim-u3')::uuid, 'แผนก Sale Chat', (select id from unit_type where name = 'แผนก'), md5('kpim-u1')::uuid, null);
insert into job_position(id, name, family_id) values (md5('kpim-p1')::uuid, 'ผู้จัดการแผนก', (select id from job_family where name = 'ผู้บริหาร')), (md5('kpim-p2')::uuid, 'QC', (select id from job_family where name = 'พนักงาน')), (md5('kpim-p3')::uuid, 'Training Officer', (select id from job_family where name = 'พนักงาน')), (md5('kpim-p4')::uuid, 'After-Sales', (select id from job_family where name = 'พนักงาน'));
update employee set unit_id = md5('kpim-u2')::uuid, position_id = md5('kpim-p1')::uuid, manager_id = null where id = md5('kpim-e1')::uuid;
update employee set unit_id = md5('kpim-u2')::uuid, position_id = md5('kpim-p2')::uuid, manager_id = md5('kpim-e1')::uuid where id = md5('kpim-e2')::uuid;
update employee set unit_id = md5('kpim-u2')::uuid, position_id = md5('kpim-p2')::uuid, manager_id = md5('kpim-e1')::uuid where id = md5('kpim-e3')::uuid;
update employee set unit_id = md5('kpim-u2')::uuid, position_id = md5('kpim-p3')::uuid, manager_id = md5('kpim-e1')::uuid where id = md5('kpim-e4')::uuid;
update employee set unit_id = md5('kpim-u2')::uuid, position_id = md5('kpim-p4')::uuid, manager_id = md5('kpim-e1')::uuid where id = md5('kpim-e5')::uuid;
insert into kpi(id, code, name, name_en, direction, method, input, unit, freq, calc, num_label, den_label) values
(md5('kpim-k1')::uuid, 'COR-01', 'ยอดขายเทียบปีก่อน', 'Sales Target (YoY)', 'up', 'linear', 'value', '%', 'annual', 'ยอดขายจริง ÷ ยอดขายปีก่อน × 100', '', ''),
(md5('kpim-k2')::uuid, 'COR-02', 'กำไรประจำปี', 'Annual Profit', 'up', 'linear', 'value', '%', 'annual', 'กำไรสุทธิ ÷ กำไรเป้าหมาย × 100', '', ''),
(md5('kpim-k3')::uuid, 'COR-03', 'มูลค่าสินค้าคงคลังเทียบเป้า', 'Inventory Value within Target', 'down', 'linear', 'value', '%', 'annual', 'เป้ามูลค่าคงคลัง ÷ มูลค่าคงคลังจริง × 100', '', ''),
(md5('kpim-k4')::uuid, 'COR-04', 'อายุสินค้าคงคลังในเกณฑ์', 'Stock Aging', 'up', 'linear', 'value', '%', 'annual', 'มูลค่า Stock ในเกณฑ์อายุ ÷ Stock ทั้งหมด × 100', '', ''),
(md5('kpim-k5')::uuid, 'COR-05', 'ค่าใช้จ่ายบุคลากรต่อยอดขาย', 'Personnel Cost to Revenue', 'down', 'linear', 'value', '%', 'annual', 'ค่าใช้จ่ายบุคลากรรวม ÷ รายได้รวม × 100', '', ''),
(md5('kpim-k11')::uuid, 'QCT-01', 'สุ่มตรวจสาย/แชทตามแผน', 'Audit Plan Coverage', 'up', 'linear', 'value', '%', 'monthly', 'Audit ที่ทำเสร็จ ÷ Audit ตามแผน × 100', '', ''),
(md5('kpim-k12')::uuid, 'QCT-02', 'ความแม่นยำของผลตรวจ', 'QC & Scoring Accuracy', 'up', 'linear', 'value', '%', 'monthly', 'ออเดอร์ที่ตรวจซ้ำแล้วผลตรงกัน ÷ ออเดอร์ที่ตรวจซ้ำ × 100', '', ''),
(md5('kpim-k13')::uuid, 'QCT-03', 'ตรวจพบและรายงานปัญหาร้ายแรง', 'Critical Issue Detection', 'up', 'linear', 'value', '%', 'monthly', 'Critical ที่รายงานภายใน SLA ÷ Critical ทั้งหมด × 100', '', ''),
(md5('kpim-k14')::uuid, 'QCT-04', 'ความสำเร็จของแผนอบรม', 'Training Plan Completion', 'up', 'linear', 'value', '%', 'monthly', 'หลักสูตรที่จัดสำเร็จ ÷ แผน × 100', '', ''),
(md5('kpim-k15')::uuid, 'QCT-05', 'ประสิทธิผลการอบรม', 'Training Effectiveness', 'up', 'linear', 'value', '%', 'monthly', 'Pre/Post Test + Skill Assessment + ผล QC หลังอบรม', '', ''),
(md5('kpim-k16')::uuid, 'QCT-06', 'ผลทางธุรกิจหลังอบรม', 'Post-Training Business Result', 'up', 'linear', 'value', '%', 'monthly', '(ผลหลังอบรม − ผลก่อนอบรม) ÷ ผลก่อนอบรม × 100', '', ''),
(md5('kpim-k17')::uuid, 'QCT-07', 'อัตราลาออก', 'Turnover Control', 'down', 'linear', 'value', '%', 'monthly', 'พนักงานลาออก ÷ พนักงานเฉลี่ย × 100 ต่อเดือน', '', ''),
(md5('kpim-k18')::uuid, 'QCT-08', 'อุบัติเหตุจนหยุดงาน', 'Zero Lost Time Accident', 'down', 'pass', 'value', 'ครั้ง', 'monthly', 'จำนวนอุบัติเหตุที่ทำให้หยุดงาน', '', ''),
(md5('kpim-k21')::uuid, 'QC-01', 'ปริมาณการตรวจประเมินสายสนทนา', 'Call Audit Volume', 'up', 'linear', 'ratio', '%', 'monthly', 'สายที่ตรวจจริง ÷ สายที่ต้องตรวจ × 100', 'สายที่ตรวจจริง', 'สายที่ต้องตรวจ'),
(md5('kpim-k22')::uuid, 'QC-02', 'ความสำเร็จของการตรวจตามกำหนดเวลา', 'Audit Completion', 'up', 'linear', 'ratio', '%', 'monthly', 'งานที่เสร็จทันกำหนด ÷ งานที่ได้รับมอบหมาย × 100', 'งานที่เสร็จทันกำหนด', 'งานที่ได้รับมอบหมาย'),
(md5('kpim-k23')::uuid, 'QC-03', 'ความแม่นยำของผู้ตรวจสอบคุณภาพ', 'QC Accuracy', 'up', 'linear', 'value', '%', 'monthly', 'ผลตรวจที่ถูกต้อง ÷ งานที่สุ่มตรวจทวน × 100', '', ''),
(md5('kpim-k24')::uuid, 'QC-04', 'อัตราการตรวจพบข้อผิดพลาดร้ายแรง', 'Critical Error Detection', 'up', 'linear', 'ratio', '%', 'monthly', 'Critical ที่ QC ตรวจพบถูกต้อง ÷ Critical ทั้งหมด × 100', 'Critical ที่ตรวจพบ', 'Critical ทั้งหมด'),
(md5('kpim-k25')::uuid, 'QC-05', 'ความแม่นยำในการให้คะแนน', 'Scoring Accuracy', 'up', 'linear', 'value', '%', 'monthly', 'เคสที่คะแนนตรงมาตรฐาน ÷ เคสที่สุ่มทวน × 100', '', ''),
(md5('kpim-k26')::uuid, 'QC-06', 'ความครบถ้วนของการให้ Feedback', 'Feedback Completion', 'up', 'linear', 'ratio', '%', 'monthly', 'เคสที่ Feedback ครบ ÷ เคสที่ต้อง Feedback × 100', 'เคสที่ Feedback ครบ', 'เคสที่ต้อง Feedback'),
(md5('kpim-k27')::uuid, 'QC-07', 'ความถูกต้องในการส่งต่อปัญหา', 'Escalation Accuracy', 'up', 'linear', 'value', '%', 'monthly', 'เคสที่ส่งต่อถูกต้อง ÷ เคสที่ต้องส่งต่อ × 100', '', ''),
(md5('kpim-k31')::uuid, 'AS-01', 'เคลมเสร็จภายใน 1 วันทำการ', 'Claim within 1 Day', 'up', 'linear', 'ratio', '%', 'monthly', 'เคสที่คีย์เคลมหรือส่งเอกสารใน 1 วันทำการ ÷ เคสทั้งหมด × 100', 'เคสที่เสร็จใน 1 วัน', 'เคสทั้งหมด'),
(md5('kpim-k32')::uuid, 'AS-02', 'อัตราเคสค้างเกิน 7 วัน', 'Pending Case Rate', 'down', 'linear', 'ratio', '%', 'monthly', 'เคสที่ยังไม่ได้ข้อสรุปเกิน 7 วัน ÷ เคสทั้งหมด × 100', 'เคสค้างเกิน 7 วัน', 'เคสทั้งหมด'),
(md5('kpim-k33')::uuid, 'AS-03', 'แก้ไขจบในการติดต่อครั้งแรก', 'First Contact Resolution', 'up', 'linear', 'ratio', '%', 'monthly', 'เคสที่ติดต่อครั้งเดียวจนได้ข้อสรุป ÷ เคสทั้งหมด × 100', 'เคสที่จบครั้งแรก', 'เคสทั้งหมด'),
(md5('kpim-k34')::uuid, 'AS-04', 'ความถูกต้องของข้อมูลเคลม', 'Claim Data Accuracy', 'up', 'linear', 'ratio', '%', 'monthly', 'เคสที่บันทึกข้อมูลครบถูกต้อง ÷ เคสที่ตรวจ × 100', 'เคสที่ข้อมูลครบถูกต้อง', 'เคสที่ตรวจ'),
(md5('kpim-k35')::uuid, 'AS-05', 'อัตราการระบุสาเหตุการเคลม', 'Claim Root Cause', 'up', 'linear', 'ratio', '%', 'monthly', 'เคสที่ระบุสาเหตุตามหมวดมาตรฐาน ÷ เคสที่ได้รับหลักฐาน × 100', 'เคสที่ระบุสาเหตุ', 'เคสที่ได้หลักฐาน');
insert into scorecard(id, level_id, owner_id) values (md5('kpim-s1')::uuid, (select id from kpi_level where sort = 1), md5('kpim-u1')::uuid);
insert into scorecard_item(scorecard_id, kpi_id, weight, target, threshold, parent_kpi_id, sort) values (md5('kpim-s1')::uuid, md5('kpim-k1')::uuid, 30, 120, null, null, 1), (md5('kpim-s1')::uuid, md5('kpim-k2')::uuid, 30, 120, null, null, 2), (md5('kpim-s1')::uuid, md5('kpim-k3')::uuid, 10, 30, null, null, 3), (md5('kpim-s1')::uuid, md5('kpim-k4')::uuid, 10, 95, null, null, 4), (md5('kpim-s1')::uuid, md5('kpim-k5')::uuid, 20, 7.75, null, null, 5);
insert into scorecard(id, level_id, owner_id) values (md5('kpim-s2')::uuid, (select id from kpi_level where sort = 2), md5('kpim-u2')::uuid);
insert into scorecard_item(scorecard_id, kpi_id, weight, target, threshold, parent_kpi_id, sort) values (md5('kpim-s2')::uuid, md5('kpim-k11')::uuid, 10, 95, null, md5('kpim-k1')::uuid, 1), (md5('kpim-s2')::uuid, md5('kpim-k12')::uuid, 15, 95, null, md5('kpim-k2')::uuid, 2), (md5('kpim-s2')::uuid, md5('kpim-k13')::uuid, 20, 95, null, md5('kpim-k2')::uuid, 3), (md5('kpim-s2')::uuid, md5('kpim-k14')::uuid, 10, 95, null, md5('kpim-k1')::uuid, 4), (md5('kpim-s2')::uuid, md5('kpim-k15')::uuid, 20, 90, null, md5('kpim-k1')::uuid, 5), (md5('kpim-s2')::uuid, md5('kpim-k16')::uuid, 15, 10, null, md5('kpim-k1')::uuid, 6), (md5('kpim-s2')::uuid, md5('kpim-k17')::uuid, 5, 3, null, md5('kpim-k5')::uuid, 7), (md5('kpim-s2')::uuid, md5('kpim-k18')::uuid, 5, 0, null, md5('kpim-k2')::uuid, 8);
insert into scorecard(id, level_id, owner_id) values (md5('kpim-s3')::uuid, (select id from kpi_level where sort = 3), md5('kpim-p2')::uuid);
insert into scorecard_item(scorecard_id, kpi_id, weight, target, threshold, parent_kpi_id, sort) values (md5('kpim-s3')::uuid, md5('kpim-k21')::uuid, 20, 95, null, md5('kpim-k11')::uuid, 1), (md5('kpim-s3')::uuid, md5('kpim-k22')::uuid, 15, 95, null, md5('kpim-k11')::uuid, 2), (md5('kpim-s3')::uuid, md5('kpim-k23')::uuid, 20, 95, null, md5('kpim-k12')::uuid, 3), (md5('kpim-s3')::uuid, md5('kpim-k24')::uuid, 15, 95, null, md5('kpim-k13')::uuid, 4), (md5('kpim-s3')::uuid, md5('kpim-k25')::uuid, 15, 90, null, md5('kpim-k12')::uuid, 5), (md5('kpim-s3')::uuid, md5('kpim-k26')::uuid, 10, 100, null, md5('kpim-k13')::uuid, 6), (md5('kpim-s3')::uuid, md5('kpim-k27')::uuid, 5, 98, null, md5('kpim-k13')::uuid, 7);
insert into scorecard(id, level_id, owner_id) values (md5('kpim-s4')::uuid, (select id from kpi_level where sort = 3), md5('kpim-p4')::uuid);
insert into scorecard_item(scorecard_id, kpi_id, weight, target, threshold, parent_kpi_id, sort) values (md5('kpim-s4')::uuid, md5('kpim-k31')::uuid, 35, 90, null, md5('kpim-k12')::uuid, 1), (md5('kpim-s4')::uuid, md5('kpim-k32')::uuid, 30, 10, null, md5('kpim-k13')::uuid, 2), (md5('kpim-s4')::uuid, md5('kpim-k33')::uuid, 10, 75, null, md5('kpim-k12')::uuid, 3), (md5('kpim-s4')::uuid, md5('kpim-k34')::uuid, 10, 98, null, md5('kpim-k12')::uuid, 4), (md5('kpim-s4')::uuid, md5('kpim-k35')::uuid, 15, 100, null, md5('kpim-k13')::uuid, 5);
insert into cycle(id, name, freq, start_date, end_date) values (md5('kpim-c1')::uuid, 'ต.ค. 2569', 'monthly', '2026-10-01', '2026-10-31');
insert into actual(cycle_id, owner_kind, owner_id, kpi_id, n, d, v) values
(md5('kpim-c1')::uuid, 'unit', md5('kpim-u2')::uuid, md5('kpim-k11')::uuid, null, null, 53.13),
(md5('kpim-c1')::uuid, 'unit', md5('kpim-u2')::uuid, md5('kpim-k12')::uuid, null, null, 81.58),
(md5('kpim-c1')::uuid, 'unit', md5('kpim-u2')::uuid, md5('kpim-k13')::uuid, null, null, 100),
(md5('kpim-c1')::uuid, 'unit', md5('kpim-u2')::uuid, md5('kpim-k14')::uuid, null, null, 100),
(md5('kpim-c1')::uuid, 'unit', md5('kpim-u2')::uuid, md5('kpim-k15')::uuid, null, null, 71.9),
(md5('kpim-c1')::uuid, 'unit', md5('kpim-u2')::uuid, md5('kpim-k16')::uuid, null, null, 3.54),
(md5('kpim-c1')::uuid, 'unit', md5('kpim-u2')::uuid, md5('kpim-k17')::uuid, null, null, 0),
(md5('kpim-c1')::uuid, 'unit', md5('kpim-u2')::uuid, md5('kpim-k18')::uuid, null, null, 0),
(md5('kpim-c1')::uuid, 'emp', md5('kpim-e2')::uuid, md5('kpim-k21')::uuid, 1910, 2730, null),
(md5('kpim-c1')::uuid, 'emp', md5('kpim-e2')::uuid, md5('kpim-k22')::uuid, 1910, 1910, null),
(md5('kpim-c1')::uuid, 'emp', md5('kpim-e2')::uuid, md5('kpim-k23')::uuid, null, null, 87),
(md5('kpim-c1')::uuid, 'emp', md5('kpim-e2')::uuid, md5('kpim-k24')::uuid, 2, 2, null),
(md5('kpim-c1')::uuid, 'emp', md5('kpim-e2')::uuid, md5('kpim-k25')::uuid, null, null, 68),
(md5('kpim-c1')::uuid, 'emp', md5('kpim-e2')::uuid, md5('kpim-k26')::uuid, 2, 2, null),
(md5('kpim-c1')::uuid, 'emp', md5('kpim-e2')::uuid, md5('kpim-k27')::uuid, null, null, 99),
(md5('kpim-c1')::uuid, 'emp', md5('kpim-e3')::uuid, md5('kpim-k21')::uuid, 336, 1496, null),
(md5('kpim-c1')::uuid, 'emp', md5('kpim-e3')::uuid, md5('kpim-k22')::uuid, 336, 336, null),
(md5('kpim-c1')::uuid, 'emp', md5('kpim-e3')::uuid, md5('kpim-k24')::uuid, 0, 1, null),
(md5('kpim-c1')::uuid, 'emp', md5('kpim-e5')::uuid, md5('kpim-k31')::uuid, 167, 191, null),
(md5('kpim-c1')::uuid, 'emp', md5('kpim-e5')::uuid, md5('kpim-k32')::uuid, 371, 724, null),
(md5('kpim-c1')::uuid, 'emp', md5('kpim-e5')::uuid, md5('kpim-k33')::uuid, 149, 191, null),
(md5('kpim-c1')::uuid, 'emp', md5('kpim-e5')::uuid, md5('kpim-k34')::uuid, 191, 192, null),
(md5('kpim-c1')::uuid, 'emp', md5('kpim-e5')::uuid, md5('kpim-k35')::uuid, 223, 229, null);
commit;
