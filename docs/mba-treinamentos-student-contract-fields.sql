-- Expansão aditiva, preserva cadastros e certificados existentes.
begin;
alter table public.mba_training_students
 add column cpf text check(cpf is null or cpf ~ '^[0-9]{11}$'),
 add column birth_date date,
 add column nationality text check(length(nationality)<=60),
 add column civil_status text check(civil_status in ('solteiro','casado','divorciado','viuvo','uniao_estavel','separado')),
 add column profession text check(length(profession)<=120),
 add column postal_code text check(postal_code is null or postal_code ~ '^[0-9]{8}$'),
 add column street text check(length(street)<=180),
 add column address_number text check(length(address_number)<=20),
 add column complement text check(length(complement)<=100),
 add column district text check(length(district)<=100),
 add column municipality text check(length(municipality)<=100),
 add column state text check(state is null or state in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
 add column updated_at timestamptz,
 add column updated_by uuid;
create unique index mba_training_students_cpf_unique on public.mba_training_students(cpf) where cpf is not null;
alter table public.mba_training_enrollments
 add column agreed_price_cents integer check(agreed_price_cents between 0 and 100000000),
 add column payment_method text check(payment_method in ('pix','dinheiro','cartao_credito','cartao_debito','boleto','transferencia','outro','cortesia')),
 add column payment_installments integer check(payment_installments between 1 and 60),
 add column payment_due_on date,
 add column payment_terms text check(length(payment_terms)<=500),
 add column commercial_updated_at timestamptz,
 add column commercial_updated_by uuid,
 add constraint mba_training_payment_consistency check(payment_method is distinct from 'cortesia' or agreed_price_cents=0);
commit;
