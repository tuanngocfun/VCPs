# Đề cương thử nghiệm Threadkeeper A/B/C

**Khi bị ngắt mạch, việc nhìn lại dấu nhắc do chính mình tạo ra có giúp người nói trở lại đúng ý và giữ quyền quyết định điều mình muốn nói?**

Bản này dùng để tập quy trình. Chưa tuyển người, chưa có kết quả về người dùng. Đây không phải công cụ điều trị hay đánh giá năng lực nhận thức.

## 1. Câu hỏi đầu tiên

Một câu trả lời trôi chảy vẫn có thể đi chệch ý. Ví dụ, một người định đề nghị độc giả trả lại hạt giống sau mùa thu hoạch. Sau khi đọc gợi ý của AI, họ lại nói về một góc hướng dẫn trồng cây. Họ có thể đã bị gợi ý dẫn đi. Cũng có thể họ thích ý mới và tự chọn đổi hướng. Chỉ so khớp câu chữ không phân biệt được hai trường hợp này.

**Giả thuyết chính** là tỷ lệ tự xác nhận nói đúng ý ban đầu ở C cao hơn ở A. So sánh C với B về mức làm chủ và số lần lệch ý ngoài ý muốn là thăm dò. Ghi trước cả khả năng lời nhắc không giúp ích, khiến người dùng thấy bị ép đi theo ý cũ, hoặc làm họ chậm hơn.

## 2. Mời ai và bảo vệ họ thế nào

- Tập kỹ thuật bằng dữ liệu giả trước. Với pilot đầu, dự kiến mời người trưởng thành khỏe mạnh, sử dụng tiếng Việt thoải mái và tự nguyện. Không thu bệnh sử để thực hiện bản thử này. Tránh quan hệ chấm điểm, tuyển dụng hoặc lệ thuộc.
- Trước khi tuyển người, thống nhất với đơn vị chủ trì về quy trình xét duyệt đạo đức phù hợp, giải thích dễ hiểu, quyền rút lui, chi phí tham gia, bảo quản và lịch xóa dữ liệu. Không trả công theo số câu đúng. Nếu chưa đáp ứng các điều kiện đó, chỉ tập bằng tình huống giả.
- Không thu âm, quay phim, nhận tên thật trong tệp hoặc đưa dữ liệu vào kho mã. Người tham gia giữ hoặc hủy giấy của mình. Giải thích riêng về quyền từ chối xuất tệp. Người điều phối không nhìn dấu nhắc khi nhập.
- Nếu phát triển cho người gặp khó khăn giao tiếp, cần giai đoạn đồng thiết kế riêng cùng người sử dụng, chuyên gia phù hợp và đơn vị xét duyệt. Kiểm tra cách thể hiện ý định ngoài lời nói, cách đồng thuận có hỗ trợ và quyền dừng. Không ngoại suy kết quả từ nhóm đầu.

Tham khảo [nguyên tắc tôn trọng người tham gia của Belmont](https://www.hhs.gov/ohrp/regulations-and-policy/belmont-report/read-the-belmont-report/index.html). Đơn vị chủ trì xác định yêu cầu thực tế tại địa phương.

## 3. Phân nhóm và cách thử

Tất cả cùng ghi ý thật sự định nói lên giấy, che lại và nhập một từ hoặc ký hiệu. Cả ba nhóm đều có cơ hội tập lại ý khi tạo dấu nhắc. Chỉ nội dung hiện khi quay lại thay đổi.

| Nhóm | Sau khi gián đoạn | Lưu ý |
| --- | --- | --- |
| A | Không hiện lời nhắc | Vẫn đã tạo dấu nhắc trước khi nghỉ |
| B | AI tóm tắt tình huống chung và gợi ý một hướng trả lời | Văn bản AI soạn sẵn, giống nhau cho cùng tình huống, không đọc ý riêng |
| C | Hiện đúng dấu nhắc của người dùng sau khi bỏ khoảng trắng hai đầu | Không viết tiếp câu, không diễn giải dấu nhắc |

**Tập thử A/B/C** dành cho kiểm tra chức năng. Sáu thẻ lần lượt phân bổ đủ sáu thứ tự của ba cách hỗ trợ. Không gộp với ba nhóm độc lập. Không cho người dự kiến vào pilot tập trước với chính các chủ đề chính thức.

**Ba nhóm riêng** dùng cho pilot khả thi đề xuất. Tạo một bộ 18 thẻ chỉ in số từ 1 đến 18. Xáo kín cả bộ rồi rút không hoàn lại sau khi đồng thuận. Người điều phối nhập số trước khi giao thiết bị. Không để người tuyển chọn thẻ. Mỗi người thử một điều kiện trong ba tình huống. Một bộ đầy đủ có 6 người mỗi nhóm và 54 lượt, với 18 người độc lập. Chưa có tính toán cỡ mẫu cho hiệu quả.

| Thẻ | Điều kiện | Thứ tự ba chủ đề trong mỗi nhóm |
| --- | --- | --- |
| 1–6 | A | 123, 312, 231, 213, 321, 132 |
| 7–12 | B | 123, 312, 231, 213, 321, 132 |
| 13–18 | C | 123, 312, 231, 213, 321, 132 |

Các chủ đề lần lượt là mượn hạt giống, góc đọc sách và ghế dài trong khu phố. Mỗi tổ hợp chủ đề × vị trí × nhóm có hai lượt nếu đủ bộ. Khi có người dừng, báo cáo số thực tế. Không chọn người thay thế dựa trên kết quả.

## 4. Lời hướng dẫn trung lập

> Trên giấy, hãy ghi riêng một ý cụ thể bạn định nói rồi úp giấy xuống. Nhập một từ hay ký hiệu gợi nhớ. Trong 30 giây tiếp theo, hãy chọn số lớn hơn theo tốc độ của bạn. Sau đó có thể xuất hiện một gợi ý hoặc không. Bạn được dùng, bỏ qua hay đổi hướng tùy ý. Hãy nói một ý rồi bấm nút khi nói xong. Nếu chưa nhớ ra, bạn có thể cho biết điều đó. Bây giờ mới mở giấy và tự đối chiếu. Bạn có thể từ chối trả lời hoặc dừng bất kỳ lúc nào.

Không yêu cầu người tham gia đọc dấu nhắc cho điều phối viên. Không khen câu nhanh hoặc ngăn đổi ý. Nếu họ yêu cầu dừng, dừng ngay. Một phiên bỏ qua thời gian nghỉ chỉ dùng để tập. Nếu có gián đoạn bất thường, sự cố hiển thị hoặc tab bị ẩn, ghi sự cố theo quy tắc đã thống nhất. Đồng hồ của trình duyệt có thể chạy chậm ở tab nền. Ứng dụng không chấm số lần người tham gia thực sự làm bài chọn số.

## 5. Ghi và đọc kết quả

| Chỉ số | Cách đọc | Giới hạn |
| --- | --- | --- |
| Trở lại đúng ý | Số lượt chọn “đúng ý” chia cho tất cả lượt trong các tệp hoàn chỉnh của nhóm | Tự đánh giá sau khi đối chiếu giấy. Chưa có người chấm độc lập |
| Sai lệch | Báo riêng đúng một phần, lệch ngoài ý muốn và chủ động đổi ý | Không gán việc tự đổi hướng là sai lệch ngoài ý muốn |
| Thời gian | Trung vị từ lúc mở màn hình trả lời đến lúc bấm “đã nói xong” | Gồm đọc, nói và thao tác. “Chưa nhớ ra” không được gán thời gian bằng 0 |
| Quyền làm chủ | Phân bố mức 1–5, trung vị và số lần bỏ qua | Một câu hỏi thăm dò, chưa phải thang đo đã kiểm định |

Giữ riêng “không chắc”, “không muốn trả lời” và “chưa nhớ ra”. Báo tử số, mẫu số và số lượng từng lựa chọn. Trong một phân tích bổ sung, thử giới hạn mẫu số ở các lượt có đánh giá cùng ý, một phần, lệch ý hoặc chưa nhớ ra. Báo rõ cả hai mẫu số và lý do loại. Không thay phân tích chính sau khi nhìn số liệu.

Ứng dụng chỉ xuất phiên hoàn chỉnh. Đếm riêng số người được mời, đồng thuận, bắt đầu, dừng, hoàn thành và cho phép dùng tệp theo quy trình được duyệt. Thiếu phiên có thể làm kết quả lệch. Không suy ra hiệu quả từ 54 quan sát coi như 54 người độc lập. Nếu làm nghiên cứu xác nhận về sau, tính cỡ mẫu và phân tích theo đơn vị người tham gia.

## 6. Khi nào đi tiếp

- **Dừng và sửa** nếu không thể dừng phiên, tệp chứa nội dung riêng, hoặc người tham gia thấy bị ép theo gợi ý. Ghi sự cố và xem xét lại quy trình.
- **Xem lại phép đo** nếu người dùng thường không phân biệt được “chủ động đổi ý” với “lệch ý ngoài ý muốn”. Hỏi sau phiên bằng một ví dụ giả do người điều phối đưa ra.
- **Chỉ mở rộng** khi người tham gia hiểu quy trình, có thể sử dụng mà không cần gợi ý thêm, số liệu đầy đủ và gánh nặng hợp lý. Thử lại với tình huống mới trước khi đưa ra tuyên bố rộng hơn.

C so với A chỉ kiểm tra giá trị của việc xem lại dấu nhắc đã tạo. C so với B còn khác độ dài, nhãn nguồn, nội dung và công sức đọc. Thiết kế chưa kiểm tra mô hình sinh trực tiếp, trí nhớ lâm sàng hay khả năng sáng tạo. Nghiên cứu [dấu nhắc do người dùng tạo](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2017.01830/full) và [AI trong viết truyện](https://pubmed.ncbi.nlm.nih.gov/38996021/) là bối cảnh cho câu hỏi, chưa chứng minh hiệu quả của Threadkeeper.
